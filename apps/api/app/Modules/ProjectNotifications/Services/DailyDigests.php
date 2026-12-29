<?php

namespace App\Modules\ProjectNotifications\Services;

use App\Models\User;
use App\Modules\Design\Services\DesignTeamWorkload;
use App\Modules\Design\Services\ListDesignCeoDecisionQueue;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Mail\DailyDigestMail;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Throwable;

/**
 * Stitch daily digest e-mail. Owner decision 2026-12-06:
 * - opt-in: nobody receives it until they turn it on for themselves;
 * - counts and notification titles only, with a link; no comment text, prices or bid details;
 * - once a day per project at 08:00 in the project's time zone, and nothing on a day with nothing new or waiting;
 * - English and Arabic together.
 * Owner decision 2026-12-11 (spec 352): early warnings may add one short sentence each (no money, bids or comment text).
 * Everything in it is read with the recipient's own current permissions, through the same reads as their inbox.
 */
final readonly class DailyDigests
{
    public const SEND_HOUR = 8;

    /** The in-app notification titles, worded as on the project page. */
    public const TITLES = [
        'design-transmittal-review-assigned' => ['A transmittal was assigned to you for review.', 'أُسند إليك إرسال للمراجعة.'],
        'design-concept-approved' => ['Your Architectural concept submission was approved.', 'تمت الموافقة على تقديمك للمفهوم المعماري.'],
        'design-concept-returned-for-revision' => ['Your Architectural concept was returned for revision.', 'أُعيد المفهوم المعماري الذي قدمته للمراجعة والتعديل.'],
        'design-revision-ceo-approved' => ['Your drawing revision was approved by the Owner CEO.', 'وافق الرئيس التنفيذي للمالك على مراجعة الرسم التي قدمتها.'],
        'design-revision-ceo-rejected' => ['Your drawing revision was rejected by the Owner CEO.', 'رفض الرئيس التنفيذي للمالك مراجعة الرسم.'],
        'design-comment-assigned' => ['A Design comment was assigned to you.', 'تم إسناد تعليق تصميم إليك.'],
        'design-comment-ready-for-review' => ['A Consultant correction is ready for your review.', 'تصحيح الاستشاري جاهز لمراجعتك.'],
        'design-comment-returned' => ['A comment was returned to you for further response.', 'أُعيد تعليق إليك لاستكمال الرد.'],
        'contract-programme-approved' => ['Your Contract programme version was approved.', 'تم اعتماد نسخة برنامج التنفيذ الخاصة بعقدك.'],
        'contract-programme-returned' => ['Your Contract programme version was returned with a reason.', 'أُعيدت نسخة برنامج التنفيذ الخاصة بعقدك مع بيان السبب.'],
        'payment-ipc-quantity-reviewed' => ['A quantity review decision is recorded for your payment claim.', 'تم تسجيل قرار مراجعة الكميات لمطالبتك المالية.'],
        'payment-ipc-re-certified' => ['The Resident Engineer recorded a certification for your payment claim.', 'سجّل المهندس المقيم اعتمادًا لمطالبتك المالية.'],
        'payment-ipc-returned-to-qs' => ['The Resident Engineer returned the payment claim to the Quantity Surveyor for review.', 'أعاد المهندس المقيم المطالبة المالية إلى حاسب الكميات للمراجعة.'],
        'payment-ipc-owner-dispute-reviewed' => ['The Resident Engineer responded to your payment claim dispute.', 'رد المهندس المقيم على اعتراضك بشأن المطالبة المالية.'],
        'payment-ipc-owner-instruction-recorded' => ['The Owner recorded a decision on your payment claim.', 'سجّل المالك قرارًا بشأن مطالبتك المالية.'],
        'payment-variation-order-decision-recorded' => ['A decision was recorded on your Variation Order proposal.', 'سُجل قرار بشأن مقترح أمر التغيير.'],
        'payment-transfer-to-record' => ['A payment was approved. Record its bank transfer.', 'اعتُمدت دفعة. سجّل تحويلها البنكي.'],
        'payment-approved' => ['The Owner approved a payment on your contract.', 'اعتمد المالك دفعة في عقدك.'],
        'payment-receipt-to-confirm' => ['A bank transfer was recorded. Confirm that you received it.', 'سُجّل تحويل بنكي. أكّد استلامه.'],
        'payment-receipt-confirmed' => ['The contractor confirmed receiving a payment.', 'أكّد المقاول استلام دفعة.'],
        'payment-variation-claim-to-check' => ['A claim for a variation is waiting for your check.', 'مطالبة عن أمر تغيير بانتظار مراجعتك.'],
        'payment-variation-claim-to-certify' => ['A claim for a variation is waiting for you to certify it.', 'مطالبة عن أمر تغيير بانتظار تصديقك.'],
        'payment-variation-claim-to-approve' => ['A certificate for a variation is waiting for your approval.', 'شهادة دفع عن أمر تغيير بانتظار اعتمادك.'],
        'payment-variation-claim-checked' => ['The Quantity Surveyor checked your claim for a variation.', 'راجع مهندس الكميات مطالبتك عن أمر التغيير.'],
        'payment-variation-claim-certified' => ['The Resident Engineer certified your claim for a variation.', 'صدّق المهندس المقيم على مطالبتك عن أمر التغيير.'],
        'payment-variation-claim-approved' => ['The Owner approved your claim for a variation.', 'اعتمد المالك مطالبتك عن أمر التغيير.'],
        'payment-variation-claim-sent-back' => ['A claim for a variation was sent back. Open it to read the reason.', 'أُعيدت مطالبة عن أمر تغيير. افتحها لقراءة السبب.'],
        'payment-rules-to-confirm' => ['New payment rules are waiting for your answer.', 'قواعد دفع جديدة بانتظار ردك.'],
        'payment-rules-owner-confirmed' => ['The Owner CEO confirmed your payment rules. The contractor answers next.', 'أكّد الرئيس التنفيذي للمالك قواعد الدفع التي أعددتها. الرد الآن على المقاول.'],
        'payment-rules-started' => ['Both sides confirmed the new payment rules. They are now in use.', 'أكّد الطرفان قواعد الدفع الجديدة، وبدأ العمل بها.'],
        'payment-rules-refused' => ['The new payment rules were refused. Open them to read the reason.', 'رُفضت قواعد الدفع الجديدة. افتحها لقراءة السبب.'],
        'payment-rules-withdrawn' => ['The new payment rules were withdrawn. No answer is needed.', 'سُحبت قواعد الدفع الجديدة. لا يلزم أي رد.'],
        'tender-bid-deadline-extended' => ['A Tender bid submission deadline was extended.', 'تم تمديد الموعد النهائي لتقديم العروض لمناقصة.'],
        'tender-addendum-issued' => ['A new Tender addendum was issued.', 'صدر ملحق جديد للمناقصة.'],
        'tender-clarification-answered' => ['Your Tender clarification received a response.', 'تم الرد على استفسارك بشأن المناقصة.'],
        'tender-prequalification-decision-recorded' => ['The Owner recorded a prequalification decision.', 'سجّل المالك قرارًا بشأن التأهيل المسبق.'],
        'tender-evaluation-committee-assigned' => ['You were assigned to a Tender technical evaluation.', 'تم تكليفك بالتقييم الفني لمناقصة.'],
        'tender-alternative-decision-recorded' => ['The Tender committee recorded a final technical decision on your alternative.', 'سجّلت لجنة المناقصة قرارًا فنيًا نهائيًا بشأن البديل الذي قدمته.'],
        'site-rfi-answer-issued' => ['The Consultant issued an answer to your Site RFI.', 'أصدر الاستشاري ردًا على طلب المعلومات الخاص بالموقع.'],
        'site-meeting-action-completed' => ['A Site meeting action was completed.', 'اكتمل إجراء من إجراءات اجتماع الموقع.'],
    ];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectNotifications $notifications,
        private DesignTeamWorkload $workload,
        private ListDesignCeoDecisionQueue $ceoQueue,
        private DigestWarnings $warnings,
    ) {}

    /** @return array{status:'available',preference:array{enabled:bool,record_version:int,email_on_file:bool,send_hour:int}}|array{status:'not-found'} */
    public function preference(User $user): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'not-found'];
        }
        $row = DB::table('daily_digest_preferences')->where('customer_account_id', $account->id)->first();

        return ['status' => 'available', 'preference' => $this->presentPreference($row, $user)];
    }

    /** @return array{status:'updated',preference:array<string,mixed>}|array{status:'not-found'|'conflict'} */
    public function setPreference(User $user, bool $enabled, int $expectedVersion): array
    {
        return DB::transaction(function () use ($user, $enabled, $expectedVersion): array {
            $account = $this->authority->customerAccountFor($user);
            if ($account === null) {
                return ['status' => 'not-found'];
            }
            $row = DB::table('daily_digest_preferences')->where('customer_account_id', $account->id)->lockForUpdate()->first();
            $current = $row === null ? 0 : (int) $row->record_version;
            if ($current !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            if ($row !== null && (bool) $row->enabled === $enabled) {
                return ['status' => 'updated', 'preference' => $this->presentPreference($row, $user)];
            }
            $now = now();
            if ($row === null) {
                DB::table('daily_digest_preferences')->insert([
                    'customer_account_id' => $account->id, 'enabled' => $enabled, 'record_version' => 1, 'changed_at' => $now,
                    'created_at' => $now, 'updated_at' => $now,
                ]);
            } else {
                DB::table('daily_digest_preferences')->where('customer_account_id', $account->id)->update([
                    'enabled' => $enabled, 'record_version' => $current + 1, 'changed_at' => $now, 'updated_at' => $now,
                ]);
            }

            return ['status' => 'updated', 'preference' => $this->presentPreference(
                DB::table('daily_digest_preferences')->where('customer_account_id', $account->id)->first(),
                $user,
            )];
        });
    }

    /**
     * Sends what is due now. Safe to run as often as wanted: each person, project and local day is claimed once.
     *
     * @return array{queued:int,empty:int,no_email:int}
     */
    public function sendDue(?CarbonImmutable $now = null): array
    {
        $now ??= CarbonImmutable::now();
        $counts = ['queued' => 0, 'empty' => 0, 'no_email' => 0];
        $subscribers = DB::table('daily_digest_preferences as preferences')
            ->join('customer_account_login_identities as identities', 'identities.customer_account_id', '=', 'preferences.customer_account_id')
            ->where('preferences.enabled', true)
            ->orderBy('preferences.customer_account_id')
            ->get(['preferences.customer_account_id as account_id', 'identities.user_id']);

        foreach ($subscribers as $subscriber) {
            $user = User::query()->find($subscriber->user_id);
            $account = $user === null ? null : $this->authority->customerAccountFor($user);
            if ($user === null || $account === null || $account->id !== $subscriber->account_id) {
                continue;
            }
            foreach ($this->projectsFor((string) $account->id) as $project) {
                try {
                    $outcome = $this->sendForProject($user, (string) $account->id, $project, $now);
                } catch (Throwable $exception) {
                    report($exception);

                    continue;
                }
                if ($outcome !== null) {
                    $counts[$outcome]++;
                }
            }
        }

        return $counts;
    }

    /** @return 'queued'|'empty'|'no_email'|null */
    private function sendForProject(User $user, string $accountId, object $project, CarbonImmutable $now): ?string
    {
        $local = $now->setTimezone((string) ($project->timezone ?: 'UTC'));
        if ($local->hour < self::SEND_HOUR) {
            return null;
        }
        $localDate = $local->toDateString();
        $exists = DB::table('daily_digest_deliveries')
            ->where('customer_account_id', $accountId)->where('project_id', $project->id)->where('local_date', $localDate)->exists();
        if ($exists) {
            return null;
        }
        $previous = DB::table('daily_digest_deliveries')
            ->where('customer_account_id', $accountId)->where('project_id', $project->id)
            ->max('covers_until');
        $from = $previous === null ? $now->subDay() : CarbonImmutable::parse((string) $previous);

        $new = $this->newNotifications($user, (string) $project->id, $from, $now);
        $waiting = $this->waiting($user, (string) $project->id);
        $newCount = array_sum(array_column($new, 'count'));
        $waitingCount = array_sum($waiting);
        $signals = $this->warnings->find($user, (string) $project->id, $now);
        $email = trim((string) $user->email);
        $status = $newCount + $waitingCount + count($signals) === 0 ? 'empty' : ($email === '' ? 'no-email' : 'queued');

        $claimed = DB::table('daily_digest_deliveries')->insertOrIgnore([
            'id' => (string) Str::uuid(), 'customer_account_id' => $accountId, 'project_id' => $project->id, 'local_date' => $localDate,
            'status' => $status, 'new_notifications' => $newCount, 'waiting_items' => $waitingCount,
            'warning_items' => count($signals),
            'covers_from' => $from, 'covers_until' => $now, 'created_at' => $now,
        ]);
        if ($claimed !== 1) {
            return null;
        }
        if ($status === 'queued') {
            $url = rtrim((string) config('identity_access.onboarding.web_url'), '/').'/dashboard/projects/'.rawurlencode((string) $project->id);
            // Worded only once the day is claimed, so a rerun never pays for the AI twice.
            $warnings = $this->warnings->words($user, (string) $project->id, (string) $project->label, $signals);
            Mail::to($email)->queue(new DailyDigestMail((string) $project->label, $localDate, $new, $waiting, $url, $warnings));
        }

        return $status === 'no-email' ? 'no_email' : $status;
    }

    /**
     * Unread inbox notifications since the last digest, grouped by title. Read through the recipient's own inbox, which
     * re-checks that each one is still theirs to see.
     *
     * @return list<array{code:string,count:int,en:string,ar:string}>
     */
    private function newNotifications(User $user, string $projectId, CarbonImmutable $from, CarbonImmutable $until): array
    {
        $inbox = $this->notifications->list($user, $projectId);
        if ($inbox['status'] !== 'ready') {
            return [];
        }
        $groups = [];
        foreach ($inbox['items'] as $item) {
            if ($item['readAt'] !== null || ! isset(self::TITLES[$item['code']])) {
                continue;
            }
            $at = CarbonImmutable::parse((string) $item['occurredAt']);
            if ($at->lte($from) || $at->gt($until)) {
                continue;
            }
            $groups[$item['code']] = ($groups[$item['code']] ?? 0) + 1;
        }
        $rows = [];
        foreach (self::TITLES as $code => [$en, $ar]) {
            if (isset($groups[$code])) {
                $rows[] = ['code' => $code, 'count' => $groups[$code], 'en' => $en, 'ar' => $ar];
            }
        }

        return $rows;
    }

    /** @return array{comments_to_answer:int,comments_to_close:int,reviews_waiting:int,ceo_decisions:int} */
    private function waiting(User $user, string $projectId): array
    {
        $own = $this->workload->ownQueue($user, $projectId) ?? ['comments_to_answer' => 0, 'comments_to_close' => 0, 'reviews_waiting' => 0];
        $ceo = $this->ceoQueue->forCurrentUser($user, $projectId);

        return [...$own, 'ceo_decisions' => $ceo === null ? 0 : count($ceo['items'])];
    }

    /** @return list<object> projects the person has a current grant on or has notifications in */
    private function projectsFor(string $accountId): array
    {
        $now = now();
        $ids = DB::table('scoped_access_grants')
            ->where('customer_account_id', $accountId)
            ->whereNotNull('scope_project_id')
            ->where('status', 'active')
            ->whereNull('revoked_at')
            ->where('effective_from', '<=', $now)
            ->where('effective_until', '>', $now)
            ->distinct()
            ->pluck('scope_project_id')
            ->merge(DB::table('project_notifications')->where('recipient_customer_account_id', $accountId)->distinct()->pluck('project_id'))
            ->map(static fn (mixed $id): string => (string) $id)
            ->unique()
            ->values()
            ->all();

        return $ids === [] ? [] : DB::table('projects')->whereIn('id', $ids)->orderBy('label')->get(['id', 'label', 'timezone'])->all();
    }

    /** @return array{enabled:bool,record_version:int,email_on_file:bool,send_hour:int} */
    private function presentPreference(?object $row, User $user): array
    {
        return [
            'enabled' => $row !== null && (bool) $row->enabled,
            'record_version' => $row === null ? 0 : (int) $row->record_version,
            'email_on_file' => trim((string) $user->email) !== '',
            'send_hour' => self::SEND_HOUR,
        ];
    }
}
