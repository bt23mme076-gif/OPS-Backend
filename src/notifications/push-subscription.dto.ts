import { IsString, Matches, MaxLength } from 'class-validator';

// The server POSTs to this address, so only the browsers' own push services are allowed.
export const PUSH_ENDPOINT =
  /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;

export class UnsubscribePushDto {
  @IsString() @MaxLength(2000) @Matches(PUSH_ENDPOINT)
  endpoint: string;
}

export class SubscribePushDto extends UnsubscribePushDto {
  @Matches(/^[\w-]{87}=?$/)
  p256dh: string;

  @Matches(/^[\w-]{22}={0,2}$/)
  auth: string;
}
