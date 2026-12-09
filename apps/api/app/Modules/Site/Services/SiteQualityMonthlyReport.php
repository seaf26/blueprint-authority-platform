<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Site\Forms\SiteFormCatalogue;
use App\Modules\Site\Forms\SiteFormValues;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Monthly quality report of one contract (spec 342), counted in project time over one calendar month:
 *  - inspection requests submitted in the month: by discipline and grade, first-time pass rate (first requests, not
 *    resubmissions, graded A or B out of those graded) and average hours from submission to the grade;
 *  - material submittals and delivery inspections, and every test form, submitted in the month: answered, passed
 *    (accepted / approved, with or without comments) and failed (rejected, not approved, revise and resubmit);
 *  - cube test reports: strength of each cube worked out again (failing load × 1000 ÷ length × width), the average
 *    and lowest, and the class strength read from "Class and type" (e.g. C30 → 30). Only a 28-day average below the
 *    class figure is marked; no other acceptance rule is applied;
 *  - NCRs (manual and grade D): opened and closed in the month, and still open at its end with their age;
 *  - concrete poured: casting reports cast in the month, trucks not marked rejected, by BOQ line;
 *  - the Inspection and Test Plan figures as of today (not as of the month end).
 * Information only.
 */
final readonly class SiteQualityMonthlyReport
{
    public const TEST_FORMS = [
        'cube-test-report', 'mortar-cube-test', 'pressure-test', 'duct-leakage-test', 'airflow-test', 'sieve-analysis',
        'field-density', 'coring-request', 'drainage-pipe-checklist', 'electrical-conduits', 'blockwork-checklist',
        'survey-checklist', 'hvac-checklist', 'pre-concrete-inspection', 'post-concrete-inspection',
        'plastering-inspection', 'finished-work-inspection', 'completed-activity-inspection',
    ];

    public const MATERIAL_FORMS = ['material-submittal', 'material-delivery-inspection'];

    private const PASS = ['accepted', 'accepted-with-comments', 'approved', 'approved-with-comments'];

    private const FAIL = ['rejected', 'revise-resubmit', 'not-approved', 'not-accepted'];

    public function __construct(private SiteForms $forms, private SiteItpCompliance $itp) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function forUser(User $user, string $contractId, string $month): array
    {
        [$account, $contract] = $this->forms->context($user, $contractId, false);
        if ($account === null || $contract === null || ! $this->forms->readsContract($account, $contract)) {
            return ['status' => 'inaccessible'];
        }
        $result = $this->forContract($contract, $month);

        return $result === null ? ['status' => 'invalid'] : ['status' => 'ready', 'result' => $result];
    }

    public static function timeZone(string $projectId): string
    {
        return (string) (DB::table('projects')->where('id', $projectId)->value('timezone') ?: 'Africa/Cairo');
    }

    /** @return array<string,mixed>|null null when the month is not YYYY-MM */
    public function forContract(SiteContractSnapshot $contract, string $month): ?array
    {
        $timeZone = self::timeZone($contract->projectId);
        if (preg_match('/\A(\d{4})-(0[1-9]|1[0-2])\z/', $month, $parts) !== 1) {
            return null;
        }
        $start = Carbon::create((int) $parts[1], (int) $parts[2], 1, 0, 0, 0, $timeZone);
        if ($start === null) {
            return null;
        }
        $from = $start->copy()->utc();
        $until = $start->copy()->addMonth()->utc();
        $inspections = $this->inspections($contract, $from, $until, $timeZone);
        $forms = DB::table('site_forms')->where('contract_id', $contract->id)->where('state', '!=', 'draft')
            ->where('submitted_at', '>=', $from)->where('submitted_at', '<', $until)
            ->orderBy('form_type')->orderBy('form_number')
            ->get(['form_type', 'form_number', 'state', 'content', 'reply', 'submitted_at']);
        $itp = $this->itp->forContract($contract);
        $withRequirement = array_filter($itp['lines'], static fn (array $line): bool => $line['required'] > 0);
        $metLines = array_filter($withRequirement, static fn (array $line): bool => $line['status'] === 'done');

        return [
            'month' => $month, 'timeZone' => $timeZone,
            'from' => $start->toDateString(), 'to' => $start->copy()->endOfMonth()->toDateString(),
            'generatedAt' => now()->toISOString(),
            'inspections' => $inspections,
            'materials' => $this->formCounts($forms, self::MATERIAL_FORMS),
            'tests' => $this->formCounts($forms, self::TEST_FORMS),
            'cubes' => $this->cubes($forms),
            'ncrs' => $this->ncrs($contract, $from, $until),
            'concrete' => $this->concrete($contract, $start->toDateString(), $start->copy()->endOfMonth()->toDateString()),
            'itp' => $itp['plan'] === null ? null : [
                'version' => $itp['plan']['version'], 'asOf' => $itp['today'], 'summary' => $itp['summary'],
                'compliancePercent' => $withRequirement === [] ? null : round(count($metLines) / count($withRequirement) * 100, 1),
            ],
        ];
    }

    /** Whether anything at all was recorded on the contract in the month (the monthly notice skips empty months). */
    public function hasActivity(SiteContractSnapshot $contract, string $month): bool
    {
        $report = $this->forContract($contract, $month);

        return $report !== null && ($report['inspections']['submitted'] > 0 || $report['ncrs']['opened'] > 0
            || $report['ncrs']['closed'] > 0 || $report['concrete']['pours'] > 0
            || array_sum(array_column($report['materials'], 'submitted')) > 0 || array_sum(array_column($report['tests'], 'submitted')) > 0);
    }

    /** @return array<string,mixed> */
    private function inspections(SiteContractSnapshot $contract, Carbon $from, Carbon $until, string $timeZone): array
    {
        $rows = DB::table('site_inspection_requests')->where('contract_id', $contract->id)->whereNotNull('submitted_at')
            ->where('submitted_at', '>=', $from)->where('submitted_at', '<', $until)
            ->get(['id', 'discipline', 'state', 'submitted_at', 'predecessor_inspection_request_id']);
        $ids = $rows->pluck('id')->all();
        $grades = [];
        if ($ids !== []) {
            foreach (DB::table('site_inspection_grade_ab_decisions')->whereIn('inspection_request_id', $ids)->get(['inspection_request_id', 'grade', 'inspected_at']) as $row) {
                $grades[$row->inspection_request_id] = [strtoupper((string) $row->grade), $row->inspected_at];
            }
            foreach (['C' => 'site_inspection_grade_c_decisions', 'D' => 'site_inspection_grade_d_decisions'] as $grade => $table) {
                foreach (DB::table($table)->whereIn('inspection_request_id', $ids)->get(['inspection_request_id', 'inspected_at']) as $row) {
                    $grades[$row->inspection_request_id] = [$grade, $row->inspected_at];
                }
            }
        }
        $total = ['submitted' => 0, 'A' => 0, 'B' => 0, 'C' => 0, 'D' => 0, 'open' => 0];
        $byDiscipline = [];
        $firstGraded = 0;
        $firstPassed = 0;
        $hours = [];
        foreach ($rows as $row) {
            $discipline = (string) $row->discipline;
            $byDiscipline[$discipline] ??= ['discipline' => $discipline] + $total;
            $grade = $grades[$row->id][0] ?? null;
            $key = in_array($grade, ['A', 'B', 'C', 'D'], true) ? $grade : 'open';
            foreach ([&$total, &$byDiscipline[$discipline]] as &$bucket) {
                $bucket['submitted']++;
                $bucket[$key]++;
            }
            unset($bucket);
            if ($grade !== null) {
                $hours[] = Carbon::parse((string) $row->submitted_at)->diffInMinutes(Carbon::parse((string) $grades[$row->id][1])) / 60;
                if ($row->predecessor_inspection_request_id === null) {
                    $firstGraded++;
                    $firstPassed += in_array($grade, ['A', 'B'], true) ? 1 : 0;
                }
            }
        }
        ksort($byDiscipline);

        return $total + [
            'firstTimePassRate' => $firstGraded === 0 ? null : round($firstPassed / $firstGraded * 100, 1),
            'averageResponseHours' => $hours === [] ? null : round(array_sum($hours) / count($hours), 1),
            'byDiscipline' => array_values($byDiscipline),
        ];
    }

    /**
     * @param  Collection<int,stdClass>  $forms
     * @param  list<string>  $types
     * @return list<array{type:string,submitted:int,answered:int,passed:int,failed:int}>
     */
    private function formCounts(Collection $forms, array $types): array
    {
        $out = [];
        foreach ($types as $type) {
            $rows = $forms->where('form_type', $type);
            if ($rows->isEmpty()) {
                continue;
            }
            $line = ['type' => $type, 'submitted' => $rows->count(), 'answered' => 0, 'passed' => 0, 'failed' => 0];
            foreach ($rows as $row) {
                $reply = $row->reply === null ? null : (array) json_decode((string) $row->reply, true);
                if ($reply === null) {
                    continue;
                }
                $line['answered']++;
                $answer = $reply['result'] ?? $reply['decision'] ?? $reply['acceptance'] ?? null;
                $line['passed'] += in_array($answer, self::PASS, true) ? 1 : 0;
                $line['failed'] += in_array($answer, self::FAIL, true) ? 1 : 0;
            }
            $out[] = $line;
        }

        return $out;
    }

    /**
     * @param  Collection<int,stdClass>  $forms
     * @return list<array<string,mixed>>
     */
    private function cubes(Collection $forms): array
    {
        $definition = SiteFormCatalogue::find('cube-test-report');
        $out = [];
        foreach ($forms->where('form_type', 'cube-test-report') as $row) {
            $content = (array) json_decode((string) $row->content, true);
            $strengths = [];
            foreach ((array) ($content['cubes'] ?? []) as $cube) {
                $strength = is_array($cube) ? self::cubeStrength($cube) : null;
                if ($strength !== null) {
                    $strengths[] = $strength;
                }
            }
            $classType = is_string($content['classType'] ?? null) ? $content['classType'] : '';
            $fcu = self::classStrength($classType);
            $average = $strengths === [] ? null : round(array_sum($strengths) / count($strengths), 1);
            $age = is_string($content['age'] ?? null) ? $content['age'] : null;
            $ids = $definition === null ? [] : SiteFormValues::workItemIds($definition['sections']['content'], $content);
            $reply = $row->reply === null ? [] : (array) json_decode((string) $row->reply, true);
            $out[] = [
                'number' => (int) $row->form_number, 'castDate' => $content['castDate'] ?? null, 'testDate' => $content['testDate'] ?? null,
                'classType' => $classType, 'classStrength' => $fcu, 'age' => $age, 'cubes' => count($strengths),
                'average' => $average, 'lowest' => $strengths === [] ? null : min($strengths),
                'workItem' => $ids === [] ? null : (($content['workItem'] ?? [])['code'] ?? null),
                'belowClass' => $age === '28' && $fcu !== null && $average !== null ? $average < $fcu : null,
                'result' => $reply['result'] ?? null,
            ];
        }

        return $out;
    }

    /** @param  array<string,mixed>  $cube */
    public static function cubeStrength(array $cube): ?float
    {
        $length = is_numeric($cube['length'] ?? null) ? (float) $cube['length'] : null;
        $width = is_numeric($cube['width'] ?? null) ? (float) $cube['width'] : null;
        $load = is_numeric($cube['load'] ?? null) ? (float) $cube['load'] : null;
        if ($length === null || $width === null || $load === null || $length <= 0 || $width <= 0) {
            return null;
        }

        return round($load * 1000 / ($length * $width), 1);
    }

    /** The class strength in N/mm² read from text such as "C30", "fcu 35" or "K 250 (25 N/mm²)"; null when unclear. */
    public static function classStrength(string $classType): ?float
    {
        if (preg_match('/(?:\bC|fcu\s*=?\s*)(\d{2,3})(?:\/(\d{2,3}))?/i', $classType, $match) === 1) {
            return (float) ($match[2] ?? $match[1]);
        }
        if (preg_match('/(\d{2,3})\s*(?:N\/mm|MPa)/i', $classType, $match) === 1) {
            return (float) $match[1];
        }

        return null;
    }

    /** @return array<string,mixed> */
    private function ncrs(SiteContractSnapshot $contract, Carbon $from, Carbon $until): array
    {
        $items = [];
        $manualClosed = DB::table('site_manual_ncr_decisions')->where('decision', 'closed')->pluck('decided_at', 'ncr_id')->all();
        foreach (DB::table('site_manual_ncrs')->where('contract_id', $contract->id)->where('issued_at', '<', $until)
            ->get(['id', 'discipline', 'description', 'severity', 'issued_at']) as $row) {
            $items[] = ['kind' => 'manual', 'discipline' => (string) $row->discipline, 'description' => (string) $row->description,
                'severity' => $row->severity === null ? null : (string) $row->severity,
                'issuedAt' => $row->issued_at, 'closedAt' => $manualClosed[$row->id] ?? null];
        }
        $gradeDClosed = DB::table('site_grade_d_ncr_decisions')->where('decision', 'closed')->pluck('decided_at', 'ncr_id')->all();
        foreach (DB::table('site_ncrs')->where('contract_id', $contract->id)->where('issued_at', '<', $until)
            ->get(['id', 'discipline', 'reason', 'issued_at']) as $row) {
            $items[] = ['kind' => 'grade-d', 'discipline' => (string) $row->discipline, 'description' => (string) $row->reason,
                'severity' => null, 'issuedAt' => $row->issued_at, 'closedAt' => $gradeDClosed[$row->id] ?? null];
        }
        $opened = 0;
        $closed = 0;
        $open = [];
        foreach ($items as $item) {
            $issued = Carbon::parse((string) $item['issuedAt']);
            $closedAt = $item['closedAt'] === null ? null : Carbon::parse((string) $item['closedAt']);
            $opened += $issued->greaterThanOrEqualTo($from) ? 1 : 0;
            $closed += $closedAt !== null && $closedAt->greaterThanOrEqualTo($from) && $closedAt->lessThan($until) ? 1 : 0;
            if ($closedAt === null || $closedAt->greaterThanOrEqualTo($until)) {
                $end = $until->copy()->min(now());
                $open[] = ['kind' => $item['kind'], 'discipline' => $item['discipline'], 'description' => mb_substr($item['description'], 0, 300),
                    'severity' => $item['severity'], 'issuedAt' => $issued->toISOString(), 'ageDays' => (int) floor($issued->diffInDays($end))];
            }
        }
        usort($open, static fn (array $a, array $b): int => $b['ageDays'] <=> $a['ageDays']);

        return ['opened' => $opened, 'closed' => $closed, 'openAtEnd' => count($open), 'open' => $open];
    }

    /** @return array{pours:int,volume:float,byItem:list<array{code:string|null,pours:int,volume:float}>} */
    private function concrete(SiteContractSnapshot $contract, string $firstDay, string $lastDay): array
    {
        $definition = SiteFormCatalogue::find('casting-report');
        $byItem = [];
        $pours = 0;
        $total = 0.0;
        foreach (DB::table('site_forms')->where('contract_id', $contract->id)->where('form_type', 'casting-report')
            ->where('state', '!=', 'draft')->get(['content']) as $row) {
            $content = (array) json_decode((string) $row->content, true);
            $date = $content['castDate'] ?? null;
            if (! is_string($date) || $date < $firstDay || $date > $lastDay) {
                continue;
            }
            $volume = 0.0;
            foreach ((array) ($content['trucks'] ?? []) as $truck) {
                if (is_array($truck) && ($truck['accepted'] ?? null) !== 'no' && is_numeric($truck['volume'] ?? null)) {
                    $volume += max(0.0, (float) $truck['volume']);
                }
            }
            $ids = $definition === null ? [] : SiteFormValues::workItemIds($definition['sections']['content'], $content);
            $code = $ids === [] ? null : (is_array($content['workItem'] ?? null) ? ($content['workItem']['code'] ?? null) : null);
            $key = $code ?? '';
            $byItem[$key] ??= ['code' => $code, 'pours' => 0, 'volume' => 0.0];
            $byItem[$key]['pours']++;
            $byItem[$key]['volume'] = round($byItem[$key]['volume'] + $volume, 2);
            $pours++;
            $total += $volume;
        }
        ksort($byItem);

        return ['pours' => $pours, 'volume' => round($total, 2), 'byItem' => array_values($byItem)];
    }
}
