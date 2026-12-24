export function createNotifier(webhook) {
  return async function notify(content) {
    if (!webhook) return;
    try {
      const response = await fetch(webhook, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // Commit messages are free text, so stop them from pinging anyone.
        body: JSON.stringify({ content: content.slice(0, 1900), allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) console.error(`Discord message failed: HTTP ${response.status}`);
    } catch (error) {
      console.error(`Discord message failed: ${error.message}`);
    }
  };
}
