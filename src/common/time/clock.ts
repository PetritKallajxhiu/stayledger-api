import { Injectable } from '@nestjs/common';

/** Source of the current time. Tests replace it to make date logic deterministic. */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
