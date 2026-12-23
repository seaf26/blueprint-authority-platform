<?php

namespace App\Modules\Equipment;

use App\Models\User;
use App\Modules\Equipment\Mail\EquipmentWarningMail;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\DailyDigests;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use stdClass;
use Throwable;

/**
 * Warnings that a machine's paper is running out (spec 367, owner decisions 2026-12-23): 30 days before, 7 days before
 * and on its last day, to whoever looks after the list; the Site Manager of the machine's contract is told on the last
 * day. The bell reads them straight from the papers, so a renewed or removed paper drops out by itself.
 */
final readonly class EquipmentWarnings
{
    /** Days before the end, nearest first. */
    public const STEPS = [0, 7, 30];

    /** The bell keeps a paper this long after it ended; the Equipment page always shows it. */
    private const SHOW_AFTER_END_DAYS = 30;

    private const LIMIT = 30;

    public function __construct(private EquipmentAccess $access, private CurrentCustomerAuthority $authority) {}

    /** @return list<array<string,mixed>> navbar bell items; the machine and paper names stay inside the company */
    public function bellItems(CustomerAccount $account): array
    {
        return array_map(static function (array $due): array {
            $paper = $due['paper'];

            return [
                'id' => (string) $paper->id,
                // A new step, or a corrected date, is news again.
                'key' => 'equipment:'.$paper->id.':'.$due['validUntil'].':'.$due['step'],
                'kind' => 'equipment-paper',
                'code' => 'equipment-paper-'.$paper->paper_type,
                'projectId' => $paper->project_id === null ? '' : (string) $paper->project_id,
                'projectLabel' => $paper->project === null ? '' : (string) $paper->project,
                'machineLabel' => $paper->name.' '.$paper->code,
                'paperTitle' => $paper->title,
                'validUntil' => $due['validUntil'],
                'daysLeft' => $due['daysLeft'],
                'targetPath' => '/dashboard/company/equipment',
                'readAt' => null,
                'occurredAt' => $due['at'],
            ];
        }, array_slice($this->due($account, EquipmentValues::today()), 0, self::LIMIT));
    }

    /**
     * The 08:00 email, for people who turned the daily email on. Safe to run as often as wanted: each person and day is
     * claimed once, and a paper is counted on the first morning after it reaches a step or is added already past one.
     *
     * @return array{queued:int,empty:int,no_email:int}
     */
    public function sendDue(?CarbonImmutable $now = null): array
    {
        $now ??= CarbonImmutable::now();
        $counts = ['queued' => 0, 'empty' => 0, 'no_email' => 0];
        if ($now->setTimezone(EquipmentValues::TIME_ZONE)->hour < DailyDigests::SEND_HOUR) {
            return $counts;
        }
        $today = EquipmentValues::today($now);
        $subscribers = DB::table('daily_digest_preferences as preferences')
            ->join('customer_account_login_identities as identities', 'identities.customer_account_id', '=', 'preferences.customer_account_id')
            ->where('preferences.enabled', true)->orderBy('preferences.customer_account_id')
            ->get(['preferences.customer_account_id as account_id', 'identities.user_id']);
        foreach ($subscribers as $subscriber) {
            try {
                $outcome = $this->sendTo($subscriber, $today, $now);
            } catch (Throwable $exception) {
                report($exception);

                continue;
            }
            if ($outcome !== null) {
                $counts[$outcome]++;
            }
        }

        return $counts;
    }

    /** @return 'queued'|'empty'|'no_email'|null */
    private function sendTo(stdClass $subscriber, string $today, CarbonImmutable $now): ?string
    {
        $user = User::query()->find($subscriber->user_id);
        $account = $user === null ? null : $this->authority->customerAccountFor($user);
        if ($user === null || $account === null || $account->id !== $subscriber->account_id
            || (! $this->access->looksAfterList($account) && $this->access->siteManagerContracts($account) === [])
            || DB::table('equipment_warning_emails')->where('customer_account_id', $account->id)->where('local_date', $today)->exists()) {
            return null;
        }
        // Times, not dates: a paper added after this morning's email, already near its end, is news tomorrow.
        $last = DB::table('equipment_warning_emails')->where('customer_account_id', $account->id)->max('created_at');
        $after = $last === null ? $now->subDay()->utc()->toDateTimeString() : (string) $last;
        $byStep = [];
        foreach ($this->due($account, $today) as $due) {
            if ($due['at'] > $after) {
                $byStep[$due['step']] = ($byStep[$due['step']] ?? 0) + 1;
            }
        }
        ksort($byStep);
        $email = trim((string) $user->email);
        $status = $byStep === [] ? 'empty' : ($email === '' ? 'no-email' : 'queued');
        $claimed = DB::table('equipment_warning_emails')->insertOrIgnore([
            'id' => (string) Str::uuid(), 'customer_account_id' => $account->id, 'local_date' => $today, 'status' => $status,
            'papers' => array_sum($byStep), 'created_at' => $now->utc(),
        ]);
        if ($claimed !== 1) {
            return null;
        }
        if ($status === 'queued') {
            $url = rtrim((string) config('identity_access.onboarding.web_url'), '/').'/dashboard/company/equipment';
            Mail::to($email)->queue(new EquipmentWarningMail($today, $byStep, $url));
        }

        return $status === 'no-email' ? 'no_email' : $status;
    }

    /**
     * The papers this person is warned about now, each at the nearest step it has reached, soonest first.
     *
     * @return list<array{paper:stdClass,validUntil:string,daysLeft:int,step:int,at:string}>
     */
    private function due(CustomerAccount $account, string $today): array
    {
        $keeper = $this->access->looksAfterList($account);
        $sites = $keeper ? [] : $this->access->siteManagerContracts($account);
        if (! $keeper && $sites === []) {
            return [];
        }
        $day = CarbonImmutable::parse($today);
        $rows = DB::table('equipment_papers as papers')
            ->join('equipment_machines as machines', 'machines.id', '=', 'papers.machine_id')
            ->leftJoin('contracts', 'contracts.id', '=', 'machines.contract_id')
            ->leftJoin('projects', 'projects.id', '=', 'contracts.project_id')
            ->where('papers.company_id', $account->company_id)->where('papers.state', 'current')->where('machines.on_list', true)
            ->when(! $keeper, fn ($query) => $query->whereIn('machines.contract_id', $sites))
            ->where('papers.valid_until', '<=', $day->addDays($keeper ? max(self::STEPS) : 0)->toDateString())
            ->where('papers.valid_until', '>=', $day->subDays(self::SHOW_AFTER_END_DAYS)->toDateString())
            ->orderBy('papers.valid_until')->orderBy('papers.id')
            ->get(['papers.id', 'papers.paper_type', 'papers.title', 'papers.valid_until', 'papers.created_at',
                'machines.name', 'machines.code', 'contracts.project_id', 'projects.label as project']);
        $due = [];
        foreach ($rows as $row) {
            $validUntil = substr((string) $row->valid_until, 0, 10);
            $daysLeft = EquipmentValues::daysLeft($validUntil, $today);
            foreach (self::STEPS as $step) {
                if ($daysLeft <= $step) {
                    $reached = CarbonImmutable::parse($validUntil, EquipmentValues::TIME_ZONE)->subDays($step);
                    $added = CarbonImmutable::parse((string) $row->created_at);
                    $due[] = [
                        'paper' => $row, 'validUntil' => $validUntil, 'daysLeft' => $daysLeft, 'step' => $step,
                        // A paper added late is news from when it was added, not from before it existed.
                        'at' => ($added->greaterThan($reached) ? $added : $reached)->utc()->toDateTimeString(),
                    ];
                    break;
                }
            }
        }

        return $due;
    }
}
