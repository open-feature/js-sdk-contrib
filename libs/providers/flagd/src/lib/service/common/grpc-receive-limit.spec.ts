import { Client, credentials, Server, ServerCredentials, status } from '@grpc/grpc-js';
import type { ServerWritableStream, ServiceDefinition } from '@grpc/grpc-js';
import { buildClientOptions } from './grpc-util';

const MIB = 1024 * 1024;
const service: ServiceDefinition = {
  sync: {
    path: '/test.ReceiveLimit/Sync',
    requestStream: false,
    responseStream: true,
    requestSerialize: (value: Buffer) => value,
    requestDeserialize: (value: Buffer) => value,
    responseSerialize: (value: Buffer) => value,
    responseDeserialize: (value: Buffer) => value,
  },
};

describe('gRPC receive limit', () => {
  it.each([
    { limit: undefined, bytes: 4 * MIB, accepted: true },
    { limit: undefined, bytes: 4 * MIB + 1, accepted: false },
    { limit: 8 * MIB, bytes: 8 * MIB, accepted: true },
    { limit: 8 * MIB, bytes: 8 * MIB + 1, accepted: false },
    { limit: 1024, bytes: 1024, accepted: true },
    { limit: 1024, bytes: 1025, accepted: false },
  ])('limit $limit, response $bytes bytes, accepted $accepted', async ({ limit, bytes, accepted }) => {
    const server = new Server();
    const payload = Buffer.alloc(bytes, 'a');
    server.addService(service, {
      sync: (call: ServerWritableStream<Buffer, Buffer>) => {
        // A stream can exceed the cap in total as long as each message fits.
        call.write(payload);
        call.write(payload);
        call.end();
      },
    });
    let client: Client | undefined;
    try {
      const port = await new Promise<number>((resolve, reject) => {
        server.bindAsync('127.0.0.1:0', ServerCredentials.createInsecure(), (error, port) => {
          if (error) reject(error);
          else resolve(port);
        });
      });
      client = new Client(`127.0.0.1:${port}`, credentials.createInsecure(), {
        ...buildClientOptions({
          host: '127.0.0.1',
          port,
          tls: false,
          deadlineMs: 5000,
          maxInboundMessageSize: limit,
        }),
        'grpc.enable_http_proxy': 0,
      });
      const stream = client.makeServerStreamRequest(
        '/test.ReceiveLimit/Sync',
        (value: Buffer) => value,
        (value: Buffer) => value,
        Buffer.alloc(0),
        { deadline: Date.now() + 5000 },
      );
      const received: Buffer[] = [];
      const completion = new Promise<void>((resolve, reject) => {
        stream.on('data', (value: Buffer) => received.push(value));
        stream.on('error', reject);
        stream.on('end', resolve);
      });
      if (accepted) {
        await completion;
        expect(received).toHaveLength(2);
        expect(received.every((value) => value.equals(payload))).toBe(true);
      } else {
        await expect(completion).rejects.toMatchObject({ code: status.RESOURCE_EXHAUSTED });
        expect(received).toHaveLength(0);
      }
    } finally {
      client?.close();
      server.forceShutdown();
    }
  });
});
