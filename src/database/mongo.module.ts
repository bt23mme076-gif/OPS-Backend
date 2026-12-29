import { Module, Global } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import mongoose from 'mongoose';

export const MONGO_DB = 'MONGO_DB';

@Global()
@Module({
  providers: [
    {
      provide: MONGO_DB,
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const uri = config.get<string>('ATYANT_MONGO_URI');
        // Fail queries at once while Mongo is down: queued ones time out as unhandled rejections and crash Node.
        mongoose.set('bufferCommands', false);
        const conn = mongoose.createConnection();
        // Login, tasks and the rest run on Postgres, so a Mongo failure must not stop the whole API.
        const connect = async () => {
          try {
            await conn.openUri(uri);
            console.log('Atyant MongoDB connected');
          } catch (err: any) {
            console.error(`Atyant MongoDB connection failed, retrying in 30s: ${err?.message}`);
            setTimeout(connect, 30_000).unref();
          }
        };
        await connect();
        return conn;
      },
    },
  ],
  exports: [MONGO_DB],
})
export class MongoModule {}