<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderOpeningRepository;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * First-release tender opening and award (owner decision 2026-12-01): after the deadline and once the attendance
 * threshold is met the committee chair opens the sealed envelopes together, the committee reads the decrypted price
 * files and records minutes, every attendee confirms the exact minutes, the Owner CEO awards with a reason (which
 * issues the Letter of Award) and the Contractor Director accepts or declines it.
 */
final readonly class TenderOpeningAward
{
    private const COMMITTEE_ROLES = ['owner-tender-committee-chair', 'owner-tender-committee-member'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderFinancialEnvelopeCipher $cipher,
        private TenderOpeningRepository $openings,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function read(User $user, string $tenderId): array
    {
        $context = $this->ownerContext($user, $tenderId, false);
        if (is_string($context)) {
            return ['status' => $context];
        }
        ['package' => $package, 'config' => $config, 'actor' => $actor] = $context;
        $session = DB::table('tender_opening_sessions')->where('tender_package_id', $tenderId)->first();
        $attendeeIds = $config === null ? [] : $this->attendeeIds((string) $config->id);

        $bids = [];
        $minutes = null;
        $loa = null;
        if ($session !== null) {
            $minutesRow = DB::table('tender_opening_minutes')->where('session_id', $session->id)->orderByDesc('version')->first();
            $minutes = $minutesRow === null ? null : $this->presentMinutes($minutesRow, $attendeeIds);
            $entries = $minutes === null ? [] : array_column($minutes['entries'], null, 'bid_id');
            $scores = $this->technicalScores($tenderId);
            $passMark = $this->technicalPassMark($tenderId);
            foreach (DB::table('tender_opening_session_bids as b')->join('companies', 'companies.id', '=', 'b.company_id')
                ->where('b.session_id', $session->id)->orderBy('b.server_received_at')
                ->get(['b.sealed_bid_id', 'b.company_id', 'b.server_received_at', 'companies.label']) as $row) {
                $bids[] = [
                    'bid_id' => $row->sealed_bid_id, 'company_id' => $row->company_id, 'company_label' => $row->label,
                    'received_at' => CarbonImmutable::parse((string) $row->server_received_at, 'UTC')->toAtomString(),
                    'technical_score_percentage' => $scores[$row->sealed_bid_id] ?? null,
                    'meets_pass_mark' => $passMark === null || ! isset($scores[$row->sealed_bid_id]) ? null : $scores[$row->sealed_bid_id] >= $passMark,
                    'minutes_entry' => $entries[$row->sealed_bid_id] ?? null,
                ];
            }
            $loa = $this->latestLetter($tenderId);
        }

        $blockers = $this->openingBlockers($package, $config, $session !== null, count($attendeeIds));
        $isChair = $config !== null && $config->chair_customer_account_id === $actor->id;
        $isAttendee = in_array($actor->id, $attendeeIds, true);
        $recommendationRow = $session === null ? null : $this->latestRecommendation($tenderId);
        $recommendation = $recommendationRow === null ? null : $this->presentRecommendation($recommendationRow, $attendeeIds, $config);
        $awardOpen = $loa === null || $loa->state === 'declined';
        $minutesFinal = $minutes !== null && $minutes['final'];

        return ['status' => 'ok', 'data' => [
            'tender_id' => $tenderId,
            'package_number' => (string) DB::table('tender_packages')->where('id', $tenderId)->value('package_number'),
            'project_id' => $package->project_id,
            'contract_id' => $loa === null ? null : DB::table('contracts')->whereRaw("JSON_UNQUOTE(JSON_EXTRACT(accepted_loa_ref, '$.recordId')) = ?", [$loa->id])->value('id'),
            'session' => $session === null ? null : [
                'session_id' => $session->id, 'opened_at' => CarbonImmutable::parse((string) $session->opened_at, 'UTC')->toAtomString(), 'bid_count' => (int) $session->bid_count,
            ],
            'blockers' => $blockers,
            // When the envelopes can be opened: the later of the scheduled time and the bid deadline.
            'opens_at' => $session !== null || $config === null ? null : $this->opensAt($package, $config),
            'technical_pass_mark_percentage' => $session === null ? null : $this->technicalPassMark($tenderId),
            'bids' => $bids,
            'minutes' => $minutes,
            'letter_of_award' => $loa === null ? null : $this->presentLetter($loa, true),
            'recommendation' => $recommendation,
            'viewer' => [
                'account_id' => $actor->id,
                'can_open' => $session === null && $isChair && $context['committee'] && $blockers === [],
                'can_record_minutes' => $session !== null && $isChair && $context['committee'] && ($loa === null || $loa->state === 'declined'),
                'can_confirm_minutes' => $session !== null && $isAttendee && $context['committee'] && $minutes !== null && ! in_array($actor->id, array_column(array_filter($minutes['confirmations']), 'account_id'), true),
                'can_view_prices' => $session !== null && $context['committee'],
                'can_award' => $session !== null && $context['ceo'] && $minutesFinal && $awardOpen,
                'can_recommend' => $session !== null && $isChair && $context['committee'] && $minutesFinal && $awardOpen,
                'can_respond_recommendation' => $recommendation !== null && $isAttendee && ! $isChair && $context['committee'] && $awardOpen
                    && ! in_array($actor->id, array_column($recommendation['responses'], 'account_id'), true),
            ],
        ]];
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    public function open(User $user, string $tenderId): array
    {
        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $tenderId): array {
            $context = $this->ownerContext($user, $tenderId, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            ['package' => $package, 'config' => $config, 'actor' => $actor, 'role' => $role] = $context;
            if (! $context['committee'] || $config === null || $config->chair_customer_account_id !== $actor->id) {
                return ['status' => 'denied'];
            }
            $existing = DB::table('tender_opening_sessions')->where('tender_package_id', $tenderId)->first();
            if ($existing !== null) {
                return ['status' => 'opened', 'data' => ['session_id' => $existing->id, 'bid_count' => (int) $existing->bid_count, 'outcome' => 'unchanged']];
            }
            $attendees = $this->attendeeIds((string) $config->id);
            $blockers = $this->openingBlockers($package, $config, false, count($attendees));
            if ($blockers !== []) {
                return ['status' => 'guard-failed', 'data' => ['blockers' => $blockers]];
            }

            $now = CarbonImmutable::now('UTC');
            $sessionId = (string) Str::uuid();
            $snapshot = [];
            foreach (DB::table('tender_sealed_bids')->where('tender_package_id', $tenderId)->orderBy('server_received_at')->get() as $bid) {
                $envelopeId = $this->currentEnvelopeId($tenderId, (string) $bid->company_id, $bid);
                $hash = $envelopeId === null ? null : DB::table('tender_bid_draft_financial_envelopes')->where('id', $envelopeId)->value('content_sha256');
                if ($envelopeId !== null && is_string($hash)) {
                    $snapshot[] = ['bid' => $bid, 'envelope' => $envelopeId, 'hash' => $hash];
                }
            }
            if ($snapshot === []) {
                return ['status' => 'guard-failed', 'data' => ['blockers' => ['no-bids']]];
            }
            DB::table('tender_opening_sessions')->insert([
                'id' => $sessionId, 'tender_package_id' => $tenderId, 'opening_configuration_id' => $config->id,
                'opened_by_customer_account_id' => $actor->id, 'bid_count' => count($snapshot), 'opened_at' => $now, 'created_at' => $now,
            ]);
            foreach ($snapshot as $item) {
                DB::table('tender_opening_session_bids')->insert([
                    'id' => (string) Str::uuid(), 'session_id' => $sessionId, 'sealed_bid_id' => $item['bid']->id, 'company_id' => $item['bid']->company_id,
                    'financial_envelope_id' => $item['envelope'], 'content_sha256' => $item['hash'],
                    'server_received_at' => $item['bid']->server_received_at, 'created_at' => $now,
                ]);
            }
            $this->event('tender.opening.opened', $sessionId, $package, $actor, $role, ['bid_count' => count($snapshot), 'attendee_count' => count($attendees)], $now);

            return ['status' => 'opened', 'data' => ['session_id' => $sessionId, 'bid_count' => count($snapshot), 'outcome' => 'opened']];
        });

        return $result;
    }

    /** @return array{status:string,bytes?:string,filename?:string,mime?:string} */
    public function price(User $user, string $tenderId, string $bidId): array
    {
        /** @var array{status:string,bytes?:string,filename?:string,mime?:string} $result */
        $result = DB::transaction(function () use ($user, $tenderId, $bidId): array {
            $context = $this->ownerContext($user, $tenderId, false);
            if (is_string($context)) {
                return ['status' => $context];
            }
            if (! $context['committee']) {
                return ['status' => 'denied'];
            }
            $session = DB::table('tender_opening_sessions')->where('tender_package_id', $tenderId)->first();
            if ($session === null) {
                return ['status' => 'not-opened'];
            }
            $row = DB::table('tender_opening_session_bids as b')->join('companies', 'companies.id', '=', 'b.company_id')
                ->where('b.session_id', $session->id)->where('b.sealed_bid_id', $bidId)->first(['b.financial_envelope_id', 'b.content_sha256', 'companies.label']);
            $envelope = $row === null ? null : DB::table('tender_bid_draft_financial_envelopes')->where('id', $row->financial_envelope_id)->first();
            if ($row === null || $envelope === null) {
                return ['status' => 'not-found'];
            }
            try {
                $bytes = $this->cipher->open(
                    (string) $envelope->ciphertext, (string) $envelope->nonce, (string) $envelope->authentication_tag,
                    (string) $envelope->tender_package_id, (string) $envelope->project_id, (string) $envelope->company_id,
                    (string) $envelope->draft_id, (string) $envelope->registration_id,
                );
            } catch (Throwable) {
                return ['status' => 'source-unavailable'];
            }
            if (! hash_equals((string) $row->content_sha256, hash('sha256', $bytes))) {
                return ['status' => 'source-unavailable'];
            }
            $now = CarbonImmutable::now('UTC');
            DB::table('tender_price_access_audits')->insert([
                'id' => (string) Str::uuid(), 'session_id' => $session->id, 'sealed_bid_id' => $bidId, 'customer_account_id' => $context['actor']->id,
                'role_reference' => $context['role'], 'byte_count' => strlen($bytes), 'accessed_at' => $now, 'created_at' => $now,
            ]);
            [$mime, $extension] = $this->describe($bytes);

            return ['status' => 'ok', 'bytes' => $bytes, 'mime' => $mime, 'filename' => 'financial-offer-'.Str::slug((string) $row->label).'.'.$extension];
        });

        return $result;
    }

    /**
     * @param  list<array<string,mixed>>  $entries
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function recordMinutes(User $user, string $tenderId, array $entries, ?string $notes): array
    {
        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $tenderId, $entries, $notes): array {
            $context = $this->ownerContext($user, $tenderId, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            ['config' => $config, 'actor' => $actor, 'role' => $role, 'package' => $package] = $context;
            if (! $context['committee'] || $config === null || $config->chair_customer_account_id !== $actor->id) {
                return ['status' => 'denied'];
            }
            $session = DB::table('tender_opening_sessions')->where('tender_package_id', $tenderId)->lockForUpdate()->first();
            if ($session === null) {
                return ['status' => 'not-opened'];
            }
            $loa = $this->latestLetter($tenderId);
            if ($loa !== null && $loa->state !== 'declined') {
                return ['status' => 'award-issued'];
            }
            $bidIds = DB::table('tender_opening_session_bids')->where('session_id', $session->id)->pluck('sealed_bid_id')->all();
            $given = array_column($entries, 'bid_id');
            sort($bidIds);
            sort($given);
            $currencies = array_unique(array_column($entries, 'currency'));
            if ($bidIds !== $given || count($currencies) !== 1) {
                return ['status' => 'invalid-entries'];
            }
            $now = CarbonImmutable::now('UTC');
            $version = (int) DB::table('tender_opening_minutes')->where('session_id', $session->id)->max('version') + 1;
            $id = (string) Str::uuid();
            $clean = array_map(static fn (array $entry): array => [
                'bid_id' => $entry['bid_id'], 'total_minor' => (int) $entry['total_minor'], 'currency' => $entry['currency'], 'remarks' => $entry['remarks'] ?? null,
            ], $entries);
            DB::table('tender_opening_minutes')->insert([
                'id' => $id, 'session_id' => $session->id, 'version' => $version, 'recorded_by_customer_account_id' => $actor->id,
                'entries' => json_encode($clean, JSON_THROW_ON_ERROR), 'notes' => $notes, 'created_at' => $now,
            ]);
            $this->event('tender.opening.minutes-recorded', $id, $package, $actor, $role, ['version' => $version], $now);

            return ['status' => 'recorded', 'data' => ['minutes_id' => $id, 'version' => $version]];
        });

        return $result;
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    public function confirmMinutes(User $user, string $tenderId, string $minutesId): array
    {
        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $tenderId, $minutesId): array {
            $context = $this->ownerContext($user, $tenderId, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            ['config' => $config, 'actor' => $actor, 'role' => $role, 'package' => $package] = $context;
            if (! $context['committee'] || $config === null) {
                return ['status' => 'denied'];
            }
            $attendees = $this->attendeeIds((string) $config->id);
            if (! in_array($actor->id, $attendees, true)) {
                return ['status' => 'denied'];
            }
            $session = DB::table('tender_opening_sessions')->where('tender_package_id', $tenderId)->lockForUpdate()->first();
            $latest = $session === null ? null : DB::table('tender_opening_minutes')->where('session_id', $session->id)->orderByDesc('version')->first();
            if ($session === null || $latest === null || $latest->id !== $minutesId) {
                return ['status' => 'not-latest'];
            }
            $now = CarbonImmutable::now('UTC');
            $inserted = DB::table('tender_opening_minute_confirmations')->insertOrIgnore([
                'id' => (string) Str::uuid(), 'minutes_id' => $minutesId, 'customer_account_id' => $actor->id, 'confirmed_at' => $now, 'created_at' => $now,
            ]);
            if ($inserted > 0) {
                $this->event('tender.opening.minutes-confirmed', $minutesId, $package, $actor, $role, ['version' => (int) $latest->version], $now);
            }
            $confirmed = DB::table('tender_opening_minute_confirmations')->where('minutes_id', $minutesId)->pluck('customer_account_id')->all();

            return ['status' => 'confirmed', 'data' => ['minutes_id' => $minutesId, 'final' => array_diff($attendees, $confirmed) === []]];
        });

        return $result;
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    public function award(User $user, string $tenderId, string $bidId, string $reason, ?string $differsReason = null): array
    {
        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $tenderId, $bidId, $reason, $differsReason): array {
            $context = $this->ownerContext($user, $tenderId, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            ['config' => $config, 'actor' => $actor, 'role' => $role, 'package' => $package] = $context;
            if (! $context['ceo'] || $config === null) {
                return ['status' => 'denied'];
            }
            $session = DB::table('tender_opening_sessions')->where('tender_package_id', $tenderId)->lockForUpdate()->first();
            if ($session === null) {
                return ['status' => 'not-opened'];
            }
            $minutes = DB::table('tender_opening_minutes')->where('session_id', $session->id)->orderByDesc('version')->first();
            if ($minutes === null) {
                return ['status' => 'minutes-not-final'];
            }
            $confirmed = DB::table('tender_opening_minute_confirmations')->where('minutes_id', $minutes->id)->pluck('customer_account_id')->all();
            if (array_diff($this->attendeeIds((string) $config->id), $confirmed) !== []) {
                return ['status' => 'minutes-not-final'];
            }
            $active = DB::table('tender_letters_of_award')->where('tender_package_id', $tenderId)->whereIn('state', ['issued', 'accepted'])->lockForUpdate()->first();
            if ($active !== null) {
                return ['status' => 'already-awarded'];
            }
            $bid = DB::table('tender_opening_session_bids')->where('session_id', $session->id)->where('sealed_bid_id', $bidId)->first();
            if ($bid === null) {
                return ['status' => 'invalid-bid'];
            }
            if (DB::table('tender_letters_of_award')->where('tender_package_id', $tenderId)->where('sealed_bid_id', $bidId)->where('state', 'declined')->exists()) {
                return ['status' => 'invalid-bid'];
            }
            // A bid can only be awarded after the assessors have technically scored it, and not below the pass mark when the
            // evaluation setup carries one. The platform sets no default pass mark.
            if (! DB::table('tender_technical_assessments')->where('tender_package_id', $tenderId)->where('sealed_bid_id', $bidId)->exists()) {
                return ['status' => 'not-assessed'];
            }
            $passMark = $this->technicalPassMark($tenderId);
            if ($passMark !== null && ($this->technicalScores($tenderId)[$bidId] ?? 0.0) < $passMark) {
                return ['status' => 'below-pass-mark'];
            }
            /** @var list<array{bid_id:string,total_minor:int,currency:string}> $entries */
            $entries = json_decode((string) $minutes->entries, true, 512, JSON_THROW_ON_ERROR);
            $entry = collect($entries)->firstWhere('bid_id', $bidId);
            if ($entry === null) {
                return ['status' => 'invalid-bid'];
            }
            // The CEO may award any bid; going against the committee's recommendation needs a reason of its own.
            $recommendation = $this->latestRecommendation($tenderId);
            $differs = $recommendation !== null && $recommendation->sealed_bid_id !== $bidId;
            $differsReason = $differsReason === null ? '' : trim($differsReason);
            if ($differs && mb_strlen($differsReason) < 3) {
                return ['status' => 'differs-reason-required'];
            }
            $now = CarbonImmutable::now('UTC');
            $id = (string) Str::uuid();
            DB::table('tender_letters_of_award')->insert([
                'recommendation_id' => $recommendation?->id, 'differs_reason' => $differs ? $differsReason : null,
                'id' => $id, 'tender_package_id' => $tenderId, 'session_id' => $session->id, 'minutes_id' => $minutes->id, 'sealed_bid_id' => $bidId,
                'company_id' => $bid->company_id, 'amount_minor' => $entry['total_minor'], 'currency' => $entry['currency'], 'reason' => $reason,
                'awarded_by_customer_account_id' => $actor->id, 'state' => 'issued', 'business_version' => 1, 'record_version' => 1,
                'awarded_at' => $now, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->event('tender.loa.issued', $id, $package, $actor, $role, ['company_id' => $bid->company_id, 'amount_minor' => $entry['total_minor'], 'currency' => $entry['currency']], $now);

            return ['status' => 'awarded', 'data' => ['letter_of_award_id' => $id, 'state' => 'issued']];
        });

        return $result;
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    public function readLetter(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $package = DB::table('tender_packages')->where('id', $tenderId)->first(['id', 'project_id', 'owner_company_id', 'state']);
        if ($actor === null || $package === null) {
            return ['status' => 'inaccessible'];
        }
        $letter = $this->latestLetter($tenderId);
        if ($letter === null) {
            return ['status' => 'inaccessible'];
        }
        if ($actor->company_id === $letter->company_id) {
            return $this->contractorRole($actor, $package) === null ? ['status' => 'denied'] : ['status' => 'ok', 'data' => $this->presentLetter($letter, false)];
        }
        if ($actor->company_id === $package->owner_company_id) {
            $context = $this->ownerContext($user, $tenderId, false);

            return is_string($context) ? ['status' => $context] : ['status' => 'ok', 'data' => $this->presentLetter($letter, true)];
        }

        return ['status' => 'inaccessible'];
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    public function respond(User $user, string $tenderId, string $decision, ?string $reason): array
    {
        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $tenderId, $decision, $reason): array {
            $actor = $this->authority->customerAccountFor($user);
            $package = DB::table('tender_packages')->where('id', $tenderId)->first(['id', 'project_id', 'owner_company_id', 'state']);
            if ($actor === null || $package === null) {
                return ['status' => 'inaccessible'];
            }
            $letter = DB::table('tender_letters_of_award')->where('tender_package_id', $tenderId)->where('company_id', $actor->company_id)->orderByDesc('awarded_at')->lockForUpdate()->first();
            if ($letter === null) {
                return ['status' => 'inaccessible'];
            }
            $role = $this->contractorRole($actor, $package);
            if ($role === null) {
                return ['status' => 'denied'];
            }
            $wanted = $decision === 'accept' ? 'accepted' : 'declined';
            if ($letter->state === $wanted) {
                return ['status' => 'responded', 'data' => $this->presentLetter($letter, false)];
            }
            if ($letter->state !== 'issued') {
                return ['status' => 'not-open'];
            }
            $now = CarbonImmutable::now('UTC');
            DB::table('tender_letters_of_award')->where('id', $letter->id)->update([
                'state' => $wanted, 'responded_by_account_id' => $actor->id, 'responded_at' => $now, 'response_reason' => $reason,
                'business_version' => DB::raw('business_version + 1'), 'record_version' => DB::raw('record_version + 1'), 'updated_at' => $now,
            ]);
            $this->event('tender.loa.'.$wanted, (string) $letter->id, $package, $actor, $role, ['decision' => $decision], $now);

            return ['status' => 'responded', 'data' => $this->presentLetter(DB::table('tender_letters_of_award')->where('id', $letter->id)->first() ?? $letter, false)];
        });

        return $result;
    }

    /**
     * The committee chair recommends one opened bid with a reason, after the minutes are final and before an award.
     * Recommending again makes a new version; the members answer that version afresh.
     *
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function recommend(User $user, string $tenderId, string $bidId, string $reason): array
    {
        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $tenderId, $bidId, $reason): array {
            $context = $this->ownerContext($user, $tenderId, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            ['config' => $config, 'actor' => $actor, 'role' => $role, 'package' => $package] = $context;
            if (! $context['committee'] || $config === null || $config->chair_customer_account_id !== $actor->id) {
                return ['status' => 'denied'];
            }
            $session = DB::table('tender_opening_sessions')->where('tender_package_id', $tenderId)->lockForUpdate()->first();
            if ($session === null) {
                return ['status' => 'not-opened'];
            }
            $minutes = DB::table('tender_opening_minutes')->where('session_id', $session->id)->orderByDesc('version')->first();
            $confirmed = $minutes === null ? [] : DB::table('tender_opening_minute_confirmations')->where('minutes_id', $minutes->id)->pluck('customer_account_id')->all();
            if ($minutes === null || array_diff($this->attendeeIds((string) $config->id), $confirmed) !== []) {
                return ['status' => 'minutes-not-final'];
            }
            $loa = $this->latestLetter($tenderId);
            if ($loa !== null && $loa->state !== 'declined') {
                return ['status' => 'award-issued'];
            }
            if (! DB::table('tender_opening_session_bids')->where('session_id', $session->id)->where('sealed_bid_id', $bidId)->exists()) {
                return ['status' => 'invalid-bid'];
            }
            $now = CarbonImmutable::now('UTC');
            $version = (int) DB::table('tender_award_recommendations')->where('tender_package_id', $tenderId)->lockForUpdate()->max('version') + 1;
            $id = (string) Str::uuid();
            DB::table('tender_award_recommendations')->insert([
                'id' => $id, 'tender_package_id' => $tenderId, 'session_id' => $session->id, 'minutes_id' => $minutes->id, 'version' => $version,
                'sealed_bid_id' => $bidId, 'reason' => $reason, 'recommended_by_customer_account_id' => $actor->id, 'created_at' => $now,
            ]);
            $this->event('tender.award.recommended', $id, $package, $actor, $role, ['version' => $version, 'bid_id' => $bidId], $now);

            return ['status' => 'recommended', 'data' => ['recommendation_id' => $id, 'version' => $version]];
        });

        return $result;
    }

    /**
     * A committee attendee other than the chair agrees or disagrees with the latest recommendation, once.
     *
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function respondToRecommendation(User $user, string $tenderId, string $recommendationId, bool $agrees, ?string $note): array
    {
        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $tenderId, $recommendationId, $agrees, $note): array {
            $context = $this->ownerContext($user, $tenderId, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            ['config' => $config, 'actor' => $actor, 'role' => $role, 'package' => $package] = $context;
            if (! $context['committee'] || $config === null || $config->chair_customer_account_id === $actor->id
                || ! in_array($actor->id, $this->attendeeIds((string) $config->id), true)) {
                return ['status' => 'denied'];
            }
            $latest = $this->latestRecommendation($tenderId);
            if ($latest === null || $latest->id !== $recommendationId) {
                return ['status' => 'recommendation-superseded'];
            }
            $loa = $this->latestLetter($tenderId);
            if ($loa !== null && $loa->state !== 'declined') {
                return ['status' => 'award-issued'];
            }
            $now = CarbonImmutable::now('UTC');
            $inserted = DB::table('tender_award_recommendation_responses')->insertOrIgnore([
                'id' => (string) Str::uuid(), 'recommendation_id' => $recommendationId, 'customer_account_id' => $actor->id,
                'agrees' => $agrees, 'note' => $note, 'created_at' => $now,
            ]);
            if ($inserted === 0) {
                return ['status' => 'already-answered'];
            }
            $this->event('tender.award.recommendation-answered', $recommendationId, $package, $actor, $role, ['agrees' => $agrees], $now);

            return ['status' => 'answered', 'data' => ['recommendation_id' => $recommendationId, 'agrees' => $agrees]];
        });

        return $result;
    }

    private function latestRecommendation(string $tenderId): ?object
    {
        return DB::table('tender_award_recommendations')->where('tender_package_id', $tenderId)->orderByDesc('version')->first();
    }

    /**
     * @param  list<string>  $attendeeIds
     * @return array<string,mixed>
     */
    private function presentRecommendation(object $row, array $attendeeIds, ?object $config): array
    {
        $responses = DB::table('tender_award_recommendation_responses as r')->join('customer_accounts as a', 'a.id', '=', 'r.customer_account_id')
            ->where('r.recommendation_id', $row->id)->orderBy('r.created_at')->get(['r.customer_account_id', 'a.label', 'r.agrees', 'r.note', 'r.created_at']);
        $answered = $responses->pluck('customer_account_id')->all();
        $chairId = $config?->chair_customer_account_id;
        $waiting = array_values(array_filter($attendeeIds, static fn (string $id): bool => $id !== $chairId && ! in_array($id, $answered, true)));
        $labels = DB::table('customer_accounts')->whereIn('id', array_merge($waiting, [(string) $row->recommended_by_customer_account_id]))->pluck('label', 'id');

        return [
            'recommendation_id' => $row->id, 'version' => (int) $row->version, 'bid_id' => $row->sealed_bid_id,
            'company_label' => (string) DB::table('tender_opening_session_bids as b')->join('companies', 'companies.id', '=', 'b.company_id')
                ->where('b.session_id', $row->session_id)->where('b.sealed_bid_id', $row->sealed_bid_id)->value('companies.label'),
            'reason' => $row->reason,
            'recommended_by' => $labels[$row->recommended_by_customer_account_id] ?? '',
            'recommended_at' => CarbonImmutable::parse((string) $row->created_at, 'UTC')->toAtomString(),
            'responses' => $responses->map(static fn (object $r): array => [
                'account_id' => $r->customer_account_id, 'label' => $r->label, 'agrees' => (bool) $r->agrees, 'note' => $r->note,
                'answered_at' => CarbonImmutable::parse((string) $r->created_at, 'UTC')->toAtomString(),
            ])->all(),
            'waiting' => array_map(static fn (string $id): array => ['account_id' => $id, 'label' => $labels[$id] ?? $id], $waiting),
        ];
    }

    /**
     * @return array{actor:CustomerAccount,package:object,config:?object,role:string,committee:bool,ceo:bool}|string a denial status when not allowed
     */
    private function ownerContext(User $user, string $tenderId, bool $lock = false): array|string
    {
        $actor = $this->authority->customerAccountFor($user);
        // The package read includes the effective bid deadline (extensions applied) and takes the package lock.
        $row = $this->openings->packageForUpdate($tenderId);
        $package = $row === null ? null : (object) $row;
        if ($package === null || $actor === null || $package->owner_company_id !== $actor->company_id) {
            return 'inaccessible';
        }
        $scope = ScopedGrantScope::tender((string) $package->project_id, $tenderId);
        $roleFor = fn (string $permission, array $roles): ?string => $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id, $permission, $scope, AppointmentRequirement::None, now(), $roles, phase: 'Tender', recordState: (string) $package->state,
        ))[0] ?? null;

        $config = DB::table('tender_opening_configurations')->where('tender_package_id', $tenderId)->orderByDesc('business_version')->first();
        $isMember = $config !== null && DB::table('tender_opening_committee_members')
            ->where('opening_configuration_id', $config->id)->where('customer_account_id', $actor->id)->exists();
        $committeeRole = $isMember ? $roleFor('tender.opening.attend', self::COMMITTEE_ROLES) : null;
        $ceoRole = $roleFor('tender.award.approve', ['owner-ceo']);
        $procurementRole = $roleFor('tender.opening.configure', ['owner-procurement-manager']);
        $role = $committeeRole ?? $ceoRole ?? $procurementRole;
        if ($role === null) {
            return 'denied';
        }

        return ['actor' => $actor, 'package' => $package, 'config' => $config, 'role' => $role, 'committee' => $committeeRole !== null, 'ceo' => $ceoRole !== null];
    }

    private function contractorRole(CustomerAccount $actor, object $package): ?string
    {
        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id, 'tender.loa.respond', ScopedGrantScope::tender((string) $package->project_id, (string) $package->id),
            AppointmentRequirement::None, now(), ['contractor-director'], phase: 'Tender', recordState: (string) $package->state,
        ))[0] ?? null;
    }

    private function opensAt(object $package, object $config): string
    {
        $scheduled = CarbonImmutable::parse((string) $config->opening_at, 'UTC');
        $deadline = $package->bid_deadline === null ? $scheduled : CarbonImmutable::parse((string) $package->bid_deadline, 'UTC');

        return ($deadline->gt($scheduled) ? $deadline : $scheduled)->toAtomString();
    }

    /** @return list<string> */
    private function openingBlockers(object $package, ?object $config, bool $opened, int $attendeeCount): array
    {
        $blockers = [];
        if ($opened) {
            return ['already-opened'];
        }
        if ($config === null) {
            $blockers[] = 'committee-configuration-missing';
        } else {
            if (CarbonImmutable::now('UTC')->lt(CarbonImmutable::parse((string) $config->opening_at, 'UTC'))) {
                $blockers[] = 'scheduled-time-not-reached';
            }
            if ($attendeeCount < (int) $config->required_attendance) {
                $blockers[] = 'attendance-threshold-not-met';
            }
        }
        if ($package->bid_deadline !== null && CarbonImmutable::now('UTC')->lt(CarbonImmutable::parse((string) $package->bid_deadline, 'UTC'))) {
            $blockers[] = 'bid-deadline-not-passed';
        }
        if (! $this->cipher->keyAvailable()) {
            $blockers[] = 'financial-envelope-key-unavailable';
        }

        return $blockers;
    }

    /** @return list<string> */
    private function attendeeIds(string $configurationId): array
    {
        return array_values(DB::table('tender_opening_attendance')->where('opening_configuration_id', $configurationId)->pluck('customer_account_id')->all());
    }

    private function currentEnvelopeId(string $tenderId, string $companyId, object $bid): ?string
    {
        $head = DB::table('tender_bid_revision_heads')->where('tender_package_id', $tenderId)->where('company_id', $companyId)->first();
        if ($head !== null && $head->current_revision_id !== null) {
            $revision = DB::table('tender_bid_revisions')->where('id', $head->current_revision_id)->value('financial_envelope_id');
            if (is_string($revision)) {
                return $revision;
            }
        }

        return is_string($bid->financial_envelope_id ?? null) ? $bid->financial_envelope_id : null;
    }

    private function technicalPassMark(string $tenderId): ?float
    {
        $value = DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)->orderByDesc('business_version')->value('technical_pass_mark_percentage');

        return $value === null ? null : (float) $value;
    }

    /** @return array<string,float> */
    private function technicalScores(string $tenderId): array
    {
        $latest = [];
        foreach (DB::table('tender_technical_assessments')->where('tender_package_id', $tenderId)->orderBy('assessment_version')
            ->get(['sealed_bid_id', 'assessor_customer_account_id', 'weighted_score_percentage']) as $row) {
            $latest[$row->sealed_bid_id][$row->assessor_customer_account_id] = (float) $row->weighted_score_percentage;
        }

        return array_map(static fn (array $scores): float => round(array_sum($scores) / count($scores), 2), $latest);
    }

    private function latestLetter(string $tenderId): ?object
    {
        return DB::table('tender_letters_of_award')->where('tender_package_id', $tenderId)->orderByDesc('awarded_at')->first();
    }

    /**
     * @param  list<string>  $attendeeIds
     * @return array<string,mixed>
     */
    private function presentMinutes(object $row, array $attendeeIds): array
    {
        $confirmations = DB::table('tender_opening_minute_confirmations as c')->join('customer_accounts as a', 'a.id', '=', 'c.customer_account_id')
            ->where('c.minutes_id', $row->id)->get(['c.customer_account_id', 'a.label', 'c.confirmed_at']);
        $confirmedIds = $confirmations->pluck('customer_account_id')->all();
        $labels = DB::table('customer_accounts')->whereIn('id', $attendeeIds)->pluck('label', 'id');

        return [
            'minutes_id' => $row->id, 'version' => (int) $row->version,
            'entries' => json_decode((string) $row->entries, true, 512, JSON_THROW_ON_ERROR), 'notes' => $row->notes,
            'recorded_at' => CarbonImmutable::parse((string) $row->created_at, 'UTC')->toAtomString(),
            'confirmations' => $confirmations->map(static fn (object $c): array => [
                'account_id' => $c->customer_account_id, 'label' => $c->label, 'confirmed_at' => CarbonImmutable::parse((string) $c->confirmed_at, 'UTC')->toAtomString(),
            ])->all(),
            'attendees' => array_map(static fn (string $id): array => ['account_id' => $id, 'label' => $labels[$id] ?? $id, 'confirmed' => in_array($id, $confirmedIds, true)], $attendeeIds),
            'final' => $attendeeIds !== [] && array_diff($attendeeIds, $confirmedIds) === [],
        ];
    }

    /** @return array<string,mixed> */
    private function presentLetter(object $row, bool $ownerView): array
    {
        $company = (string) DB::table('companies')->where('id', $row->company_id)->value('label');
        $data = [
            'letter_of_award_id' => $row->id, 'tender_id' => $row->tender_package_id, 'bid_id' => $row->sealed_bid_id,
            'company_id' => $row->company_id, 'company_label' => $company,
            'amount_minor' => (int) $row->amount_minor, 'currency' => $row->currency, 'state' => $row->state,
            'awarded_at' => CarbonImmutable::parse((string) $row->awarded_at, 'UTC')->toAtomString(),
            'responded_at' => $row->responded_at === null ? null : CarbonImmutable::parse((string) $row->responded_at, 'UTC')->toAtomString(),
            'response_reason' => $row->response_reason,
        ];
        if ($ownerView) {
            $data['reason'] = $row->reason;
            $data['differs_reason'] = $row->differs_reason ?? null;
        }

        return $data;
    }

    /**
     * @param  array<string,mixed>  $payload
     */
    private function event(string $type, string $aggregateId, object $package, CustomerAccount $actor, string $role, array $payload, CarbonImmutable $at): void
    {
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => (string) Str::uuid(), 'event_type' => $type, 'schema_version' => 1,
            'aggregate_type' => 'tender', 'aggregate_id' => $aggregateId, 'scope_company_id' => $package->owner_company_id, 'scope_project_id' => $package->project_id,
            'payload' => json_encode([...$payload, 'tender_id' => $package->id, 'actor_customer_account_id' => $actor->id, 'role_reference' => $role], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'available_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
    }

    /** @return array{0:string,1:string} */
    private function describe(string $bytes): array
    {
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes) ?: 'application/octet-stream';
        $extension = match ($mime) {
            'application/pdf' => 'pdf',
            'text/csv' => 'csv',
            'text/plain' => 'txt',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'xlsx',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
            'image/png' => 'png',
            'image/jpeg' => 'jpg',
            default => 'bin',
        };

        return [$extension === 'bin' ? 'application/octet-stream' : $mime, $extension];
    }
}
