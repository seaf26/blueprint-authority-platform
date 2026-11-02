<?php

namespace App\Modules\Tender\Services;

use App\Modules\Tender\Repositories\Contracts\TenderBidderClarificationRepository;
use Illuminate\Support\Facades\DB;

final readonly class IngestTenderClarificationEmailReply
{
    public function __construct(private TenderBidderClarificationRepository $clarifications) {}

    /** @param array<string,mixed> $payload
     * @return array<string,mixed>
     */
    public function execute(string $providerMessageId, string $senderAddress, string $correlationToken, array $payload): array
    {
        return DB::transaction(function () use ($providerMessageId, $senderAddress, $correlationToken, $payload): array {
            $prior = $this->clarifications->replyByProviderMessageForUpdate($providerMessageId);
            if ($prior !== null) {
                return ['status' => 'replayed'];
            }
            $requests = $this->clarifications->requestsByCorrelationTokenForUpdate($correlationToken);
            if (count($requests) !== 1) {
                return $this->clarifications->quarantineReply(['provider_message_id' => $providerMessageId, 'sender' => $senderAddress, 'correlation_token' => $correlationToken, 'payload' => $payload, 'reason' => $requests === [] ? 'unknown-correlation' : 'ambiguous-correlation']);
            }
            $request = $requests[0];
            if (! hash_equals(mb_strtolower($request['recipient']), mb_strtolower($senderAddress))) {
                return $this->clarifications->quarantineReply(['provider_message_id' => $providerMessageId, 'sender' => $senderAddress, 'correlation_token' => $correlationToken, 'payload' => $payload, 'reason' => 'sender-mismatch', 'request' => $request]);
            }

            return $this->clarifications->associateReply(['provider_message_id' => $providerMessageId, 'sender' => $senderAddress, 'correlation_token' => $correlationToken, 'payload' => $payload, 'request' => $request]);
        });
    }
}
