<?php

namespace App\Modules\Penalties\Services;

use App\Models\User;
use App\Modules\Site\Services\ListNcrResponseDeadlineCandidates as SiteCandidates;
use Illuminate\Support\Facades\DB;

/** Presents Site-owned deadline facts without creating financial or Pending event state. */
final readonly class ListNcrResponseDeadlineCandidates
{
    public function __construct(
        private SiteCandidates $siteCandidates,
        private ResolvePenaltyRulesProvenance $rulesProvenance,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,page:int,has_more:bool} */
    public function execute(User $user, string $contractId, int $page = 1): array
    {
        $candidates = $this->siteCandidates->execute($user, $contractId, $page);
        if ($candidates['status'] !== 'ready') {
            return ['status' => 'inaccessible', 'items' => [], 'page' => $page, 'has_more' => false];
        }

        $contract = DB::table('contracts')->where('id', $contractId)->first(['tender_package_id', 'tender_business_version']);
        if ($contract === null || ! is_string($contract->tender_package_id) || $contract->tender_package_id === ''
            || (int) $contract->tender_business_version < 1) {
            return ['status' => 'unavailable', 'items' => [], 'page' => $page, 'has_more' => false];
        }

        $rules = $this->rulesProvenance->resolve($contract->tender_package_id);
        $mapping = $rules->status === 'available' && $rules->mapping?->packageBusinessVersion === (int) $contract->tender_business_version
            ? $rules->mapping
            : null;
        $items = array_map(static fn (array $item): array => [
            ...$item,
            'event_status' => $item['response_was_timely'] ? 'no-missed-response' : 'awaiting-active-contract-rule',
            'issued_penalty_rules_ref' => $mapping === null ? null : [
                'recordType' => $mapping->rulesRecordType,
                'recordId' => $mapping->rulesRecordId,
                'businessVersion' => $mapping->rulesBusinessVersion,
                'fileVersionId' => $mapping->issuedFileVersionId,
            ],
        ], $candidates['items']);

        return ['status' => 'ready', 'items' => $items, 'page' => $candidates['page'], 'has_more' => $candidates['has_more']];
    }
}
