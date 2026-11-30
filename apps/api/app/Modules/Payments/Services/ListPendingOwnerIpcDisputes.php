<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use Illuminate\Support\Facades\Crypt;
use Throwable;

final readonly class ListPendingOwnerIpcDisputes
{
    /** @var list<string> */
    private const ROLES = ['execution-resident-engineer'];

    private const PAGE_SIZE = 100;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function execute(User $user, string $contractId, ?string $cursor = null): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || ! $this->contractIsAvailable($contract)) {
            return ['status' => 'not-found'];
        }
        if (! $this->access->allows(new ScopedAccessRequest(
            $account->id, 'payments.ipc.re-certify', ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::Execution, now(), self::ROLES, phase: 'Execution', recordState: 'qs-certified',
        ))) {
            return ['status' => 'denied'];
        }

        $after = $cursor === null ? null : $this->decodeCursor($cursor);
        if ($cursor !== null && $after === null) {
            return ['status' => 'invalid-cursor'];
        }

        $rows = $this->claims->pendingOwnerDisputesForContract(
            $contract->id,
            $contract->projectId,
            $contract->businessVersion,
            $account->id,
            $after['disputedAt'] ?? null,
            $after['disputeId'] ?? null,
            self::PAGE_SIZE + 1,
        );
        $hasMore = count($rows) > self::PAGE_SIZE;
        $page = array_slice($rows, 0, self::PAGE_SIZE);
        $items = array_map(static fn (object $row): array => [
            'disputeId' => $row->dispute_id,
            'claimRef' => ['recordType' => 'ipc-version', 'recordId' => $row->claim_id, 'businessVersion' => (int) $row->target_business_version],
            'qsDecisionId' => $row->qs_decision_id,
            'reCertificationId' => $row->re_certification_id,
            'ownerReason' => $row->owner_reason,
            'ownerActorId' => $row->owner_customer_account_id,
            'disputedAt' => $row->disputed_at,
            'certifiedQuantity' => (string) $row->certified_quantity,
            'reCertifiedAt' => $row->re_certified_at,
        ], $page);
        $last = $page === [] ? null : $page[array_key_last($page)];
        // A lookahead row means the page holds PAGE_SIZE rows, so $last is set whenever $hasMore is true.
        $nextCursor = $hasMore ? $this->encodeCursor((string) $last->disputed_at, (string) $last->dispute_id) : null;

        return ['status' => 'ok', 'items' => $items, 'nextCursor' => $nextCursor];
    }

    /** @return array{disputedAt:string,disputeId:string}|null */
    private function decodeCursor(string $cursor): ?array
    {
        if ($cursor === '' || strlen($cursor) > 2048) {
            return null;
        }
        try {
            $decoded = json_decode(Crypt::decryptString($cursor), true, 512, JSON_THROW_ON_ERROR);
        } catch (Throwable) {
            return null;
        }

        if (! is_array($decoded) || array_keys($decoded) !== ['disputedAt', 'disputeId']
            || ! is_string($decoded['disputedAt']) || $decoded['disputedAt'] === '' || strlen($decoded['disputedAt']) > 40
            || ! is_string($decoded['disputeId']) || ! preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $decoded['disputeId'])) {
            return null;
        }

        return $decoded;
    }

    private function encodeCursor(string $disputedAt, string $disputeId): string
    {
        return Crypt::encryptString(json_encode(['disputedAt' => $disputedAt, 'disputeId' => $disputeId], JSON_THROW_ON_ERROR));
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }
}
