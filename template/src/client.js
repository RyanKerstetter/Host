import geckos from '@geckos.io/client';

const canvas = document.querySelector('canvas');
const status = document.querySelector('p');
const context = canvas.getContext('2d');

// port: null keeps geckos on this page's own address, which the game host needs.
const channel = geckos({ url: location.origin, port: null });

channel.onConnect((error) => {
  if (error) {
    status.textContent = `Could not connect: ${error.message}`;
    return;
  }
  channel.on('state', ({ players, visits }) => {
    status.textContent = `${players.length} playing, ${visits} visits so far. Move your pointer.`;
    draw(players);
  });
  addEventListener('pointermove', (event) => {
    channel.emit('move', { x: event.clientX / innerWidth, y: event.clientY / innerHeight });
  });
});

channel.onDisconnect(() => {
  status.textContent = 'Disconnected. Reconnecting…';
  setTimeout(() => location.reload(), 3000);
});

function draw(players) {
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  for (const player of players) {
    context.fillStyle = `hsl(${player.hue} 70% 45%)`;
    context.beginPath();
    context.arc(player.x * canvas.width, player.y * canvas.height, player.id === channel.id ? 22 : 16, 0, Math.PI * 2);
    context.fill();
  }
}
