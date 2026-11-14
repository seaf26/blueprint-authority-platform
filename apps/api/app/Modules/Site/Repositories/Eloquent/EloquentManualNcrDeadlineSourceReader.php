<?php

namespace App\Modules\Site\Repositories\Eloquent;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Site\Repositories\Contracts\ManualNcrDeadlineSourceReader;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class EloquentManualNcrDeadlineSourceReader implements ManualNcrDeadlineSourceReader
{
    public function __construct(private SiteContractSourceReader $contracts) {}

    public function matchesManualNcrDeadlineSource(array $source): bool
    {
        $contract = $this->contracts->contractForSite($source['contract_id']);
        if ($contract === null
            || $contract->projectId !== $source['project_id']
            || $contract->awardedCompanyId !== $source['company_id']) {
            return false;
        }

        $ncr = DB::table('site_manual_ncrs')
            ->where('id', $source['ncr_record_id'])
            ->where('project_id', $source['project_id'])
            ->where('contract_id', $source['contract_id'])
            ->where('contract_business_version', $source['contract_business_version'])
            ->where('business_version', '>=', $source['ncr_business_version'])
            ->where('origin', 'manual')
            ->where('severity', $source['severity'])
            ->first(['deadline_at']);
        if ($ncr === null || ! $this->sameInstant($ncr->deadline_at, $source['original_deadline_at'])) {
            return false;
        }

        if ($source['deadline_record_type'] === 'ncr-deadline') {
            return $source['deadline_record_id'] === $source['ncr_record_id']
                && $source['deadline_business_version'] === 1
                && $this->sameInstant($source['effective_deadline_at'], $source['original_deadline_at']);
        }

        if ($source['deadline_record_type'] !== 'ncr-deadline-revision') {
            return false;
        }

        $revision = DB::table('site_manual_ncr_deadline_revisions')
            ->where('id', $source['deadline_record_id'])
            ->where('ncr_id', $source['ncr_record_id'])
            ->where('project_id', $source['project_id'])
            ->where('contract_id', $source['contract_id'])
            ->where('contract_business_version', $source['contract_business_version'])
            ->where('business_version', $source['deadline_business_version'])
            ->first(['previous_deadline_at', 'revised_deadline_at']);
        if ($revision === null || ! $this->sameInstant($revision->revised_deadline_at, $source['effective_deadline_at'])) {
            return false;
        }

        $previous = DB::table('site_manual_ncr_deadline_revisions')
            ->where('ncr_id', $source['ncr_record_id'])
            ->where('project_id', $source['project_id'])
            ->where('contract_id', $source['contract_id'])
            ->where('business_version', '<', $source['deadline_business_version'])
            ->orderByDesc('business_version')
            ->value('revised_deadline_at') ?? $ncr->deadline_at;

        return $this->sameInstant($revision->previous_deadline_at, Carbon::parse($previous));
    }

    private function sameInstant(mixed $value, Carbon $expected): bool
    {
        if ($value instanceof \DateTimeInterface) {
            $actual = Carbon::instance($value);
        } elseif (is_string($value)) {
            $actual = Carbon::parse($value);
        } else {
            return false;
        }

        return $actual->startOfSecond()->equalTo($expected->copy()->startOfSecond());
    }
}
