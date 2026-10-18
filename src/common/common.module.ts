import { Global, Module } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { CryptoService } from './crypto/crypto.service.js';
import { EventBus } from './events/event-bus.js';
import { Clock } from './time/clock.js';

/** Cross-cutting services available to every module. */
@Global()
@Module({
  providers: [AppConfig, CryptoService, EventBus, Clock],
  exports: [AppConfig, CryptoService, EventBus, Clock],
})
export class CommonModule {}
