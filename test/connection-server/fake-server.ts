import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';

type Answer = { result: unknown } | { error: string } | { raw: string } | null;

/**
 * Speaks the protocol of `q/cheetah.q`, but does not evaluate q: the test says
 * what the answer to each query is. It tests the JavaScript side only.
 */
export default class FakeServer {
  readonly queries: string[] = [];
  answer: (query: string) => Answer = () => ({ result: null });
  #server!: WebSocketServer;

  async start(): Promise<number> {
    this.#server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    this.#server.on('connection', (socket) => {
      socket.on('message', (data) => {
        const { id, query } = JSON.parse(data.toString());
        this.queries.push(query);
        const answer = this.answer(query);
        if (answer && 'raw' in answer) {
          socket.send(answer.raw);
        } else if (answer) {
          socket.send(JSON.stringify({ id, ...answer }));
        }
      });
    });
    await new Promise((resolve) => this.#server.once('listening', resolve));
    return (this.#server.address() as AddressInfo).port;
  }

  dropClients(): void {
    this.#server.clients.forEach((socket: WebSocket) => socket.terminate());
  }

  async stop(): Promise<void> {
    this.dropClients();
    await new Promise((resolve) => this.#server.close(resolve));
  }
}
