<?php

namespace App\Modules\Tender\Repositories\Contracts;

interface TenderBidderClarificationRepository
{
    /** @return array<string,mixed>|null */
    public function packageForUpdate(string $tenderId): ?array;

    /** @return array<string,mixed>|null */
    public function packageForRead(string $tenderId): ?array;

    /** @return array<string,mixed>|null */
    public function eligibleBidForUpdate(string $tenderId, string $bidId): ?array;

    public function recipientIsAuthorized(string $bidderCompanyId, string $recipient): bool;

    /** @return array<string,mixed>|null */
    public function requestByCommandForUpdate(string $commandId): ?array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function createRequest(array $facts): array;

    /** @return array<string,mixed>|null */
    public function requestByIdForUpdate(string $tenderId, string $requestId): ?array;

    /** @return list<array<string,mixed>> */
    public function requestsForBidder(string $tenderId, string $bidderCompanyId): array;

    /** @return list<array<string,mixed>> */
    public function requestsForTenderCommittee(string $tenderId): array;

    /** @return array<string,mixed>|null */
    public function responseByCommandForUpdate(string $tenderId, string $commandId): ?array;

    public function nextResponseNumberForUpdate(string $requestId): int;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function createPortalResponse(array $facts): array;

    /** @return array<string,mixed>|null */
    public function replyByProviderMessageForUpdate(string $providerMessageId): ?array;

    /** @return list<array<string,mixed>> */
    public function requestsByCorrelationTokenForUpdate(string $correlationToken): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function associateReply(array $facts): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function quarantineReply(array $facts): array;
}
