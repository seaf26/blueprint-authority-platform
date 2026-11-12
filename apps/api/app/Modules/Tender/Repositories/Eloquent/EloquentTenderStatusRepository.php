<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\Tender\Repositories\Contracts\TenderStatusRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use JsonException;

final readonly class EloquentTenderStatusRepository implements TenderStatusRepository
{
    public function packageStatus(string $tenderId): ?array
    {
        $package = DB::table('tender_packages as package')
            ->leftJoin('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->where('package.id', $tenderId)
            ->first([
                'package.id', 'package.project_id', 'package.owner_company_id', 'package.state', 'package.business_version',
                'configuration.id as requirements_version_id', 'configuration.initial_deadline', 'configuration.bid_deadline',
                'configuration.opening_at as configured_opening_at',
            ]);

        if ($package === null) {
            return null;
        }

        $extendedBidDeadline = DB::table('tender_bid_deadline_versions')
            ->where('tender_package_id', $tenderId)->orderByDesc('business_version')->first(['deadline_at', 'business_version']);
        $configuredOpening = DB::table('tender_opening_configurations')
            ->where('tender_package_id', $tenderId)->orderByDesc('business_version')->value('opening_at');

        return [
            'id' => $package->id,
            'project_id' => $package->project_id,
            'owner_company_id' => $package->owner_company_id,
            'stage' => $package->state,
            'business_version' => (string) $package->business_version,
            'requirements_version_id' => $package->requirements_version_id,
            'prequalification_deadline' => $package->initial_deadline,
            'bid_deadline' => $extendedBidDeadline->deadline_at ?? $package->bid_deadline,
            'bid_deadline_version' => (int) ($extendedBidDeadline->business_version ?? 1),
            'opening_deadline' => $configuredOpening ?? $package->configured_opening_at,
        ];
    }

    public function ownerStatus(string $tenderId, string $packageBusinessVersion): ?array
    {
        $package = DB::table('tender_packages')->where('id', $tenderId)->first(['project_id', 'business_version']);
        $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->first(['id', 'required_evidence_kinds', 'bid_deadline']);
        if ($package === null || $configuration === null || (string) $package->business_version !== $packageBusinessVersion) {
            return null;
        }

        $requiredKinds = $this->decodeKinds($configuration->required_evidence_kinds);
        if ($requiredKinds === null || $requiredKinds === []) {
            return null;
        }
        $registrations = DB::table('tender_registrations')->where('tender_package_id', $tenderId)->where('state', 'registered')->get(['id', 'company_id', 'business_version']);
        $qualifications = $this->latestQualifications($tenderId, (string) $packageBusinessVersion, (string) $configuration->id, $requiredKinds);
        if ($qualifications === null) {
            return null;
        }
        $qualified = array_values(array_filter($qualifications, static fn (array $item): bool => $item['decision'] === 'Pass' && $item['current']));
        $disqualified = count(array_filter($qualifications, static fn (array $item): bool => $item['decision'] === 'Fail'));
        $qualifiedCompanies = array_fill_keys(array_column($qualified, 'company_id'), true);

        $submittedCompanyIds = DB::table('tender_sealed_bids')
            ->where('tender_package_id', $tenderId)->where('package_business_version', $packageBusinessVersion)
            ->pluck('company_id')->map(static fn ($id): string => (string) $id)->all();
        $registeredCount = $registrations->count();
        $bidSubmitted = count($submittedCompanyIds);
        $effectiveBidDeadline = DB::table('tender_bid_deadline_versions')
            ->where('tender_package_id', $tenderId)->orderByDesc('business_version')->value('deadline_at')
            ?? $configuration->bid_deadline;
        $bidWindowClosed = is_string($effectiveBidDeadline)
            && Carbon::parse($effectiveBidDeadline, 'UTC')->utc()->lessThanOrEqualTo(Carbon::now('UTC'));
        $noBidQualified = $bidWindowClosed
            ? count(array_filter(array_keys($qualifiedCompanies), static fn (string $id): bool => ! in_array($id, $submittedCompanyIds, true)))
            : 0;
        $pendingItems = $this->pendingItems($tenderId, (string) $package->project_id, array_keys($qualifiedCompanies));
        if ($pendingItems === null) {
            return null;
        }

        return [
            'registered' => $registeredCount,
            'qualified' => count($qualified),
            'disqualified' => $disqualified,
            'bidSubmitted' => $bidSubmitted,
            'noBidQualified' => $noBidQualified,
            'pendingItems' => $pendingItems,
        ];
    }

    public function contractorStatus(string $tenderId, string $companyId, string $packageBusinessVersion): ?array
    {
        $package = DB::table('tender_packages')->where('id', $tenderId)->first(['business_version']);
        $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->first(['id', 'required_evidence_kinds']);
        if ($package === null || $configuration === null || (string) $package->business_version !== $packageBusinessVersion) {
            return null;
        }
        $requiredKinds = $this->decodeKinds($configuration->required_evidence_kinds);
        if ($requiredKinds === null || $requiredKinds === []) {
            return null;
        }
        $registration = DB::table('tender_registrations')->where('tender_package_id', $tenderId)->where('company_id', $companyId)->where('state', 'registered')->first(['id', 'project_id', 'business_version']);
        $qualification = 'none';
        if ($registration !== null) {
            $latest = DB::table('tender_prequalification_attempts as attempt')
                ->join('tender_registrations as registration', 'registration.id', '=', 'attempt.registration_id')
                ->leftJoin('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')
                ->where('attempt.tender_package_id', $tenderId)->where('attempt.registration_id', $registration->id)
                ->orderByDesc('attempt.attempt_number')
                ->first([
                    'attempt.id', 'attempt.status', 'attempt.package_business_version', 'attempt.registration_business_version',
                    'attempt.evidence_pins', 'registration.id as current_registration_id', 'registration.project_id',
                    'attempt.requirements_version_id as attempt_requirements_version_id',
                    'decision.decision', 'decision.requirements_version_id as decision_requirements_version_id', 'decision.evidence_refs',
                ]);
            if ($latest?->decision !== null && ! in_array($latest->decision, ['Pass', 'Fail'], true)) {
                return null;
            }
            if ($latest?->decision === 'Fail') {
                if ($latest->status !== 'submitted') {
                    return null;
                }
                $qualification = 'Fail';
            } elseif ($latest?->decision === 'Pass') {
                if ($latest->status !== 'submitted') {
                    return null;
                }
                $current = $this->qualificationEvidenceCurrent((array) $latest, $requiredKinds, $tenderId, $registration->project_id, $companyId, $registration->id, (int) $registration->business_version);
                if ($current === null) {
                    return null;
                }
                $qualification = (string) $latest->package_business_version === $packageBusinessVersion
                    && (int) $latest->registration_business_version === (int) $registration->business_version
                    && $latest->attempt_requirements_version_id === $configuration->id
                    && $latest->decision_requirements_version_id === $configuration->id
                    && $current ? 'Pass' : 'not-current';
            }
        }

        $acknowledged = DB::table('tender_addendum_acknowledgements as acknowledgement')
            ->join('tender_addendum_recipients as recipient', function ($join): void {
                $join->on('recipient.addendum_id', '=', 'acknowledgement.addendum_id')
                    ->on('recipient.tender_package_id', '=', 'acknowledgement.tender_package_id')
                    ->on('recipient.project_id', '=', 'acknowledgement.project_id')
                    ->on('recipient.company_id', '=', 'acknowledgement.company_id');
            })
            ->join('tender_addenda as addendum', 'addendum.id', '=', 'acknowledgement.addendum_id')
            ->where('acknowledgement.tender_package_id', $tenderId)->where('acknowledgement.company_id', $companyId)
            ->whereNotNull('recipient.package_business_version')->where('recipient.package_business_version', '>', 0)
            ->whereColumn('acknowledgement.package_business_version', 'recipient.package_business_version')
            ->whereColumn('acknowledgement.addendum_version', 'addendum.business_version')
            ->orderBy('addendum.number')->pluck('addendum.number')->map(static fn ($number): int => (int) $number)->values()->all();
        $hasBid = DB::table('tender_sealed_bids')->where('tender_package_id', $tenderId)->where('company_id', $companyId)
            ->where('package_business_version', $packageBusinessVersion)->exists();
        $clarifications = DB::table('tender_clarifications')->where('tender_package_id', $tenderId)->where('requester_company_id', $companyId)
            ->orderBy('asked_at')->pluck('id')->map(static fn ($id): string => (string) $id)->all();

        return [
            'registration' => $registration === null ? 'none' : 'registered',
            'qualification' => $qualification,
            'acknowledgedAddendumNumbers' => $acknowledged,
            'bidStatus' => $hasBid ? 'submitted' : 'no-bid',
            'clarificationIds' => $clarifications,
        ];
    }

    /**
     * @param  list<string>  $requiredKinds
     * @return list<array{company_id:string,decision:string,current:bool}>|null
     */
    private function latestQualifications(string $tenderId, string $packageVersion, string $requirementsVersionId, array $requiredKinds): ?array
    {
        $attempts = DB::table('tender_prequalification_attempts as attempt')
            ->join('tender_registrations as registration', 'registration.id', '=', 'attempt.registration_id')
            ->leftJoin('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')
            ->where('attempt.tender_package_id', $tenderId)->where('registration.state', 'registered')
            ->whereNotExists(static function ($query): void {
                $query->selectRaw('1')->from('tender_prequalification_attempts as newer')
                    ->whereColumn('newer.registration_id', 'attempt.registration_id')
                    ->whereColumn('newer.attempt_number', '>', 'attempt.attempt_number');
            })
            ->get([
                'attempt.id', 'attempt.company_id', 'attempt.status', 'attempt.package_business_version', 'attempt.registration_business_version',
                'attempt.requirements_version_id as attempt_requirements_version_id', 'attempt.evidence_pins',
                'registration.id as current_registration_id', 'registration.project_id',
                'registration.business_version as current_registration_version', 'decision.decision',
                'decision.requirements_version_id as decision_requirements_version_id', 'decision.evidence_refs',
            ]);

        $result = [];
        foreach ($attempts as $attempt) {
            if ($attempt->decision === null) {
                continue;
            }
            if (! in_array($attempt->decision, ['Pass', 'Fail'], true) || $attempt->status !== 'submitted') {
                return null;
            }
            if ($attempt->decision === 'Fail') {
                // A recorded failure remains part of the Owner's disqualification count.
                // Current evidence is required only to make a Pass eligible for qualification.
                $result[] = ['company_id' => (string) $attempt->company_id, 'decision' => 'Fail', 'current' => false];

                continue;
            }
            $evidenceCurrent = $this->qualificationEvidenceCurrent(
                (array) $attempt, $requiredKinds, $tenderId, (string) $attempt->project_id, (string) $attempt->company_id,
                (string) $attempt->current_registration_id, (int) $attempt->current_registration_version,
            );
            if ($evidenceCurrent === null) {
                return null;
            }
            $current = (string) $attempt->package_business_version === $packageVersion
                && (int) $attempt->registration_business_version === (int) $attempt->current_registration_version
                && $attempt->attempt_requirements_version_id === $requirementsVersionId
                && $attempt->decision_requirements_version_id === $requirementsVersionId
                && $evidenceCurrent;
            $result[] = ['company_id' => (string) $attempt->company_id, 'decision' => (string) $attempt->decision, 'current' => $current];
        }

        return $result;
    }

    /**
     * @param  array<string,mixed>  $attempt
     * @param  list<string>  $requiredKinds
     */
    private function qualificationEvidenceCurrent(array $attempt, array $requiredKinds, string $tenderId, string $projectId, string $companyId, string $registrationId, int $registrationVersion): ?bool
    {
        $pins = $this->decodeJsonList($attempt['evidence_pins'] ?? null);
        $decisionRefs = $this->decodeJsonList($attempt['evidence_refs'] ?? null);
        if ($pins === null || $decisionRefs === null || count($pins) !== count($requiredKinds) || count($decisionRefs) !== count($requiredKinds)) {
            return null;
        }
        $pinsByKind = [];
        $expectedDecisionRefs = [];
        foreach ($pins as $pin) {
            if (! is_array($pin) || ! is_string($pin['evidenceKind'] ?? null) || ! is_string($pin['fileVersionId'] ?? null)
                || ! is_string($pin['mediaType'] ?? null) || ! array_key_exists('expiresAt', $pin)
                || ! is_array($pin['evidenceRef'] ?? null) || ! in_array($pin['evidenceKind'], $requiredKinds, true)
                || isset($pinsByKind[$pin['evidenceKind']])) {
                return null;
            }
            $pinsByKind[$pin['evidenceKind']] = $pin;
            $expectedDecisionRefs[] = [
                'fileVersionId' => $pin['fileVersionId'], 'evidenceKind' => $pin['evidenceKind'], 'reference' => $pin['evidenceRef'],
            ];
        }
        if (array_diff($requiredKinds, array_keys($pinsByKind)) !== []
            || $this->canonicalJson($expectedDecisionRefs) !== $this->canonicalJson($decisionRefs)) {
            return null;
        }

        $evidence = DB::table('tender_prequalification_attempt_evidence as evidence')
            ->leftJoin('controlled_file_versions as file', 'file.file_version_id', '=', 'evidence.file_version_id')
            ->where('evidence.attempt_id', $attempt['id'])
            ->get([
                'evidence.file_version_id', 'evidence.evidence_kind', 'evidence.evidence_ref', 'file.file_version_id as source_file_version_id',
                'file.project_id', 'file.uploader_company_id', 'file.scope_company_id', 'file.scope_tender_id', 'file.scope_contract_id',
                'file.owning_record_type', 'file.owning_record_id', 'file.owning_business_version', 'file.lifecycle',
                'file.replaces_file_version_id', 'file.media_type', 'file.expires_at',
            ]);
        if ($evidence->count() !== count($requiredKinds) || $evidence->pluck('evidence_kind')->unique()->count() !== count($requiredKinds)
            || array_diff($requiredKinds, $evidence->pluck('evidence_kind')->all()) !== []) {
            return null;
        }
        $current = true;
        foreach ($evidence as $row) {
            $pin = $pinsByKind[$row->evidence_kind] ?? null;
            $reference = $this->decodeJsonObject($row->evidence_ref);
            if ($pin === null || $reference === null || $row->source_file_version_id !== $row->file_version_id
                || $row->file_version_id !== $pin['fileVersionId'] || $row->project_id !== $projectId
                || $row->uploader_company_id !== $companyId || $row->scope_company_id !== $companyId
                || $row->scope_tender_id !== $tenderId || $row->scope_contract_id !== null
                || $row->owning_record_type !== 'tender.prequalification-evidence' || $row->owning_record_id !== $registrationId
                || (int) $row->owning_business_version !== $registrationVersion || $row->lifecycle !== 'original'
                || $row->replaces_file_version_id !== null || $row->media_type !== $pin['mediaType']
                || $this->canonicalJson($reference) !== $this->canonicalJson($pin['evidenceRef'])) {
                return null;
            }
            if ($pin['expiresAt'] !== $row->expires_at) {
                return null;
            }
            $expiry = $this->evidenceExpirationState([$row->expires_at]);
            if ($expiry === null) {
                return null;
            }
            $current = $current && $expiry;
        }

        return $current;
    }

    /** @param list<string|null> $expiryDates */
    private function evidenceExpirationState(array $expiryDates): ?bool
    {
        $current = true;
        foreach ($expiryDates as $expiresAt) {
            if ($expiresAt === null) {
                continue;
            }
            try {
                $expiresOn = Carbon::parse($expiresAt, 'UTC')->startOfDay();
                $today = Carbon::now('UTC')->startOfDay();
                $current = $current && ! $expiresOn->lessThan($today);
            } catch (\Throwable) {
                return null;
            }
        }

        return $current;
    }

    /**
     * @param  list<string>  $qualifiedCompanyIds
     * @return list<array{kind:string,recordId:string,accountableParty:string,ageMinutes:int}>|null
     */
    private function pendingItems(string $tenderId, string $projectId, array $qualifiedCompanyIds): ?array
    {
        $pending = [];
        $clarifications = DB::table('tender_clarifications as clarification')
            ->leftJoin('tender_clarification_responses as response', function ($join): void {
                $join->on('response.clarification_id', '=', 'clarification.id')->whereRaw('response.response_version = (select max(latest.response_version) from tender_clarification_responses as latest where latest.clarification_id = clarification.id)');
            })
            ->where('clarification.tender_package_id', $tenderId)
            ->get(['clarification.id', 'clarification.asked_at', 'response.id as response_id', 'response.disposition']);
        foreach ($clarifications as $item) {
            $age = $this->ageMinutes($item->asked_at);
            if ($age === null) {
                return null;
            }
            $scopeChangeWithoutAddendum = $item->disposition === 'ScopeChangePending' && ! DB::table('tender_addenda')
                ->where('tender_package_id', $tenderId)->where('source_clarification_id', $item->id)->exists();
            if ($item->response_id !== null && ! $scopeChangeWithoutAddendum) {
                continue;
            }
            $pending[] = [
                'kind' => 'clarification', 'recordId' => (string) $item->id, 'accountableParty' => 'Design.ProjectDirector',
                'ageMinutes' => $age,
            ];
        }

        if ($qualifiedCompanyIds !== []) {
            $addenda = DB::table('tender_addendum_recipients as recipient')
                ->join('tender_addenda as addendum', 'addendum.id', '=', 'recipient.addendum_id')
                ->where('recipient.tender_package_id', $tenderId)->where('recipient.project_id', $projectId)
                ->whereColumn('addendum.tender_package_id', 'recipient.tender_package_id')
                ->whereColumn('addendum.project_id', 'recipient.project_id')
                ->whereIn('recipient.company_id', $qualifiedCompanyIds)
                ->get(['addendum.id', 'addendum.number', 'addendum.business_version', 'addendum.issued_at', 'recipient.company_id', 'recipient.package_business_version']);
            foreach ($addenda as $item) {
                $age = $this->ageMinutes($item->issued_at);
                if ($age === null) {
                    return null;
                }
                $acknowledged = is_numeric($item->package_business_version) && (int) $item->package_business_version > 0
                    && DB::table('tender_addendum_acknowledgements')->where('addendum_id', $item->id)
                        ->where('tender_package_id', $tenderId)->where('project_id', $projectId)
                        ->where('company_id', $item->company_id)->where('addendum_version', $item->business_version)
                        ->where('package_business_version', (int) $item->package_business_version)
                        ->exists();
                if (! $acknowledged) {
                    $pending[] = [
                        'kind' => 'addendum', 'recordId' => (string) $item->id, 'accountableParty' => (string) $item->company_id,
                        'ageMinutes' => $age,
                    ];
                }
            }
        }

        return $pending;
    }

    private function ageMinutes(string $timestamp): ?int
    {
        try {
            $difference = now('UTC')->getTimestamp() - Carbon::parse($timestamp)->utc()->getTimestamp();
        } catch (\Throwable) {
            return null;
        }

        return max(0, (int) floor($difference / 60));
    }

    /** @return list<string>|null */
    private function decodeKinds(mixed $raw): ?array
    {
        try {
            $value = is_string($raw) ? json_decode($raw, true, 512, JSON_THROW_ON_ERROR) : $raw;
        } catch (JsonException) {
            return null;
        }
        if (! is_array($value) || ! array_is_list($value) || $value === []) {
            return null;
        }
        foreach ($value as $kind) {
            if (! is_string($kind) || $kind === '') {
                return null;
            }
        }

        if (count(array_unique($value)) !== count($value)) {
            return null;
        }

        return $value;
    }

    /** @return list<mixed>|null */
    private function decodeJsonList(mixed $raw): ?array
    {
        try {
            $value = is_string($raw) ? json_decode($raw, true, 512, JSON_THROW_ON_ERROR) : $raw;
        } catch (JsonException) {
            return null;
        }

        return is_array($value) && array_is_list($value) ? $value : null;
    }

    /** @return array<string,mixed>|null */
    private function decodeJsonObject(mixed $raw): ?array
    {
        try {
            $value = is_string($raw) ? json_decode($raw, true, 512, JSON_THROW_ON_ERROR) : $raw;
        } catch (JsonException) {
            return null;
        }

        return is_array($value) && ! array_is_list($value) ? $value : null;
    }

    private function canonicalJson(mixed $value): string
    {
        $normalize = function (mixed $current) use (&$normalize): mixed {
            if (! is_array($current)) {
                return $current;
            }
            if (array_is_list($current)) {
                return array_map($normalize, $current);
            }
            ksort($current);

            return array_map($normalize, $current);
        };

        return json_encode($normalize($value), JSON_THROW_ON_ERROR);
    }
}
