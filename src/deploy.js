// Deploys one game. `system` does the real work (git, builds, systemd); tests pass a fake.
export async function deploy(game, { store, system, notify, now = () => new Date() }) {
  const { name } = game;
  const previous = store.state(name).live;
  let commit = null;
  let release = null;
  let switched = false;
  let stage = 'pulling';

  const enter = (phase) => {
    stage = phase;
    store.updateState(name, { phase, phaseSince: now().toISOString() });
  };

  try {
    enter('pulling');
    commit = await system.fetchCommit(game);
    release = await system.createRelease(game, commit.sha);

    enter('building');
    await system.build(game, release);

    enter('starting');
    switched = true;
    await system.activate(game, release);
    if (!(await system.waitUntilHealthy(game))) {
      throw new Error('The new version started but /health did not respond.');
    }
  } catch (error) {
    let restored = Boolean(previous);
    if (switched) restored = await rollBack(game, previous, system);
    if (release) await system.deleteRelease(game, release).catch(() => {});
    store.updateState(name, {
      phase: 'idle',
      // A failed pull may be a network blip, so leave it eligible for the next check.
      ...(commit && { attemptedSha: commit.sha }),
      failure: { stage, sha: commit?.sha ?? null, message: commit?.message ?? null, at: now().toISOString() },
    });
    console.error(`${name}: update failed while ${stage}: ${error.message}`);
    if (commit) {
      const outcome = restored ? 'The previous version is still running.' : 'No working version is running.';
      await notify(`❌ **${name}** failed while ${stage}: "${commit.message}". ${outcome}`);
    }
    return false;
  }

  store.updateState(name, {
    phase: 'idle',
    attemptedSha: commit.sha,
    failure: null,
    live: { ...commit, release, deployedAt: now().toISOString() },
  });
  await system.pruneReleases(game, [release, previous?.release]).catch((error) => {
    console.error(`${name}: could not delete old releases: ${error.message}`);
  });
  console.log(`${name}: now running "${commit.message}" (${commit.sha.slice(0, 7)})`);
  await notify(`✅ **${name}** updated to "${commit.message}"\n${game.url}`);
  return true;
}

async function rollBack(game, previous, system) {
  try {
    if (!previous) {
      await system.stop(game);
      return false;
    }
    await system.activate(game, previous.release);
    return await system.waitUntilHealthy(game);
  } catch (error) {
    console.error(`${game.name}: could not restore the previous version: ${error.message}`);
    return false;
  }
}

// Checks every game for new commits. One game's problem never stops the others.
export async function poll(context) {
  const { store, system } = context;
  for (const game of store.games()) {
    try {
      // Only one command runs at a time, so an unfinished phase means the last one was interrupted.
      if (store.state(game.name).phase !== 'idle') {
        store.updateState(game.name, { phase: 'idle', attemptedSha: null });
      }
      const head = await system.remoteHead(game);
      if (store.state(game.name).checkError) store.updateState(game.name, { checkError: null });
      if (head !== store.state(game.name).attemptedSha) await deploy(game, context);
    } catch (error) {
      console.error(`${game.name}: could not check GitHub: ${error.message}`);
      store.updateState(game.name, { checkError: new Date().toISOString() });
    }
  }
}
