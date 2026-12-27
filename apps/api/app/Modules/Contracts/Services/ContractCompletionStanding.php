<?php

namespace App\Modules\Contracts\Services;

use App\Modules\Contracts\Repositories\Contracts\ContractCompletionRepository;
use Carbon\CarbonImmutable;

/**
 * Where completion and the defects period of a contract stand, for the parts of the app that wait for them (spec 363,
 * section 6). It carries no authority of its own: the caller decides who may ask.
 */
final readonly class ContractCompletionStanding
{
    public function __construct(private ContractCompletionRepository $records) {}

    /**
     * Days are counted as the defect form counts them: a defect can still be reported on the last day of the period.
     *
     * @return array{issued:bool,countersigned:bool,period_set:bool,completed_on:?string,period_ends_on:?string,in_force:bool,period_ended:bool,open_defects:int}
     */
    public function forContract(string $contractId): array
    {
        $certificate = $this->records->latestCertificate($contractId);
        $days = $this->records->configuration($contractId)['defects_liability_duration_days'] ?? null;
        $countersigned = $certificate !== null
            && $this->records->certificateApproval($contractId, (string) $certificate['id'], (int) $certificate['certificate_version']) !== null;
        $completedOn = $certificate === null ? null : CarbonImmutable::parse((string) $certificate['effective_date'])->toDateString();
        $endsOn = $completedOn === null || $days === null ? null : CarbonImmutable::parse($completedOn)->addDays((int) $days)->toDateString();
        $today = now()->toDateString();

        return [
            'issued' => $certificate !== null, 'countersigned' => $countersigned, 'period_set' => $days !== null,
            'completed_on' => $completedOn, 'period_ends_on' => $endsOn,
            'in_force' => $countersigned && $days !== null && $completedOn <= $today,
            'period_ended' => $endsOn !== null && $today > $endsOn,
            'open_defects' => $this->records->openDefectCount($contractId),
        ];
    }
}
