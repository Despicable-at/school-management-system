import { spawn } from 'node:child_process';

const port = process.env.PORT || '5000';
const server = spawn('python3', ['-m', 'http.server', port, '--bind', '0.0.0.0'], {
  stdio: 'inherit',
});

server.on('error', (error) => {
  console.error(`Could not start the development server: ${error.message}`);
  process.exitCode = 1;
});

server.on('close', (code) => {
  process.exitCode = code ?? 1;
});
