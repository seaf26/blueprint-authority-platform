<?php

namespace App\Modules\Penalties\Services;

use App\Models\User;
use App\Modules\Site\Services\ListConsultantSiteSlaBreaches;
use Illuminate\Support\Facades\DB;

final readonly class ListConsultantSlaPenaltyCandidates
{
    public function __construct(
        private ListConsultantSiteSlaBreaches $siteBreaches,
        private ResolvePenaltyRulesProvenance $rulesProvenance,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,page:int,has_more:bool} */
    public function execute(User $user, string $contractId, int $page = 1): array
    {
        // Reuse Site's existing scoped contract.read check and exact immutable breach projection.
        $breaches = $this->siteBreaches->execute($user, $contractId, $page);
        if ($breaches['status'] !== 'ready') {
            return ['status' => 'inaccessible', 'items' => [], 'page' => $page, 'has_more' => false];
        }

        $contractTender = DB::table('contracts')->where('id', $contractId)->first(['tender_package_id', 'tender_business_version']);
        if ($contractTender === null || ! is_string($contractTender->tender_package_id) || $contractTender->tender_package_id === ''
            || (int) $contractTender->tender_business_version < 1) {
            return ['status' => 'unavailable', 'items' => [], 'page' => $page, 'has_more' => false];
        }

        $rules = $this->rulesProvenance->resolve($contractTender->tender_package_id);
        $items = array_map(
            static fn (array $breach): array => ConsultantSlaPenaltyCandidateProjection::fromBreach($breach, $rules, (int) $contractTender->tender_business_version),
            $breaches['items'],
        );

        return ['status' => 'ready', 'items' => $items, 'page' => $breaches['page'], 'has_more' => $breaches['has_more']];
    }
}
