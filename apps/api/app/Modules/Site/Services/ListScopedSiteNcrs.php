<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteManualNcrRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;
use Throwable;

/** Returns a small contract-scoped NCR projection with no file or storage metadata. */
final readonly class ListScopedSiteNcrs
{
    private const PAGE_SIZE = 50;

    private const CANDIDATE_BATCH_SIZE = 100;

    private const STATES = ['open', 'closed'];

    private const DISCIPLINES = ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'];

    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private SiteManualNcrRepository $ncrs, private FileVersionRepository $versions) {}

    /** @return array{status:string,items?:list<array<string,mixed>>,nextCursor?:?string} */
    public function execute(User $user, string $contractId, ?string $cursor = null): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || ! $this->active($contract)) {
            return ['status' => 'inaccessible'];
        }
        $after = $cursor === null ? null : $this->decodeCursor($cursor, $contract->id, $actor->id);
        if ($cursor !== null && $after === null) {
            return ['status' => 'invalid-cursor'];
        }

        $authorisedRows = [];
        $afterIssuedAt = $after['issuedAt'] ?? null;
        $afterId = $after['ncrId'] ?? null;
        do {
            $candidates = $this->ncrs->forContractAfter($contract->id, $afterIssuedAt, $afterId, self::CANDIDATE_BATCH_SIZE);
            foreach ($candidates as $ncr) {
                if ($this->canReadAnyState($actor->id, $actor->company_id, $contract, [$ncr->state], [$ncr->discipline])) {
                    $authorisedRows[] = $ncr;
                    if (count($authorisedRows) > self::PAGE_SIZE) {
                        break 2;
                    }
                }
            }
            $lastCandidate = $candidates === [] ? null : $candidates[array_key_last($candidates)];
            $afterIssuedAt = $lastCandidate?->issued_at;
            $afterId = $lastCandidate?->id;
        } while (count($candidates) === self::CANDIDATE_BATCH_SIZE);

        // An empty list is only for people who may read NCRs here; anyone else must not learn that the contract or its NCRs exist.
        if ($authorisedRows === []
            && ! $this->canReadAnyState($actor->id, $actor->company_id, $contract, self::STATES, self::DISCIPLINES)) {
            return ['status' => 'inaccessible'];
        }

        $pageRows = array_slice($authorisedRows, 0, self::PAGE_SIZE);
        $items = [];
        foreach ($pageRows as $ncr) {
            $issuedAt = Carbon::parse($ncr->issued_at);
            $latestResponse = $this->ncrs->latestResponse($ncr->id);
            $deadlineRevisions = $this->ncrs->deadlineRevisionsForNcr($ncr->id);
            $currentDeadline = $deadlineRevisions === [] ? $ncr->deadline_at : $deadlineRevisions[array_key_last($deadlineRevisions)]->revised_deadline_at;
            $evidence = $this->evidence($ncr->evidence_refs, 'ncr', $contract, 'site-ncr', $ncr->id, 1, $ncr->issuer_company_id);
            foreach ($this->ncrs->responsesForNcr($ncr->id) as $response) {
                $evidence = [...$evidence, ...$this->evidence($response->evidence_refs, 'response', $contract, 'site-ncr-response', $response->id, (int) $response->business_version, $response->submitted_by_company_id)];
            }
            foreach ($this->ncrs->decisionsForNcr($ncr->id) as $decision) {
                $evidence = [...$evidence, ...$this->evidence($decision->evidence_refs, 'decision', $contract, 'site-ncr-decision', $decision->id, (int) $decision->business_version, $decision->decided_by_company_id)];
            }
            $items[] = [
                'ref' => ['recordType' => 'ncr', 'recordId' => $ncr->id, 'businessVersion' => (int) $ncr->business_version],
                'contractId' => $contract->id,
                'discipline' => $ncr->discipline,
                'location' => $ncr->location,
                'description' => $ncr->description,
                'correctiveAction' => $ncr->required_corrective_action,
                'severity' => $ncr->severity,
                'state' => $ncr->state,
                'origin' => $ncr->origin,
                'responsibleCompanyId' => $contract->awardedCompanyId,
                'issuedByAccountId' => $ncr->issued_by_customer_account_id,
                'issuedAt' => $issuedAt->toISOString(),
                'ageHours' => max(0, (int) floor($issuedAt->diffInSeconds(now()) / 3600)),
                'originalDeadlineAt' => Carbon::parse($ncr->deadline_at)->toISOString(),
                'deadlineAt' => Carbon::parse($currentDeadline)->toISOString(),
                'deadlineRevisions' => array_map(static fn (object $revision): array => [
                    'ref' => ['recordId' => (string) $revision->id, 'businessVersion' => (int) $revision->business_version],
                    'previousDeadlineAt' => Carbon::parse($revision->previous_deadline_at)->toISOString(),
                    'revisedDeadlineAt' => Carbon::parse($revision->revised_deadline_at)->toISOString(),
                    'reason' => (string) $revision->reason,
                    'authorityRole' => (string) $revision->authority_role,
                    'decidedByAccountId' => (string) $revision->decided_by_customer_account_id,
                    'decidedAt' => Carbon::parse($revision->decided_at)->toISOString(),
                ], $deadlineRevisions),
                'canChangeDeadline' => $ncr->state === 'open' && $this->canChangeDeadline($actor->id, $actor->company_id, $contract, $ncr->discipline),
                'evidenceCount' => count($evidence),
                'evidence' => $evidence,
                'latestResponseRef' => $latestResponse === null ? null : ['recordType' => 'ncr-response', 'recordId' => $latestResponse->id, 'businessVersion' => (int) $latestResponse->business_version],
            ];
        }

        $last = $pageRows === [] ? null : $pageRows[array_key_last($pageRows)];

        return [
            'status' => 'ready',
            'items' => $items,
            'nextCursor' => count($authorisedRows) > self::PAGE_SIZE && $last !== null
                ? $this->encodeCursor($contract->id, $actor->id, (string) $last->issued_at, (string) $last->id)
                : null,
        ];
    }

    /** @return array{issuedAt:string,ncrId:string}|null */
    private function decodeCursor(string $cursor, string $contractId, string $actorId): ?array
    {
        if ($cursor === '' || strlen($cursor) > 2048) {
            return null;
        }
        try {
            $decoded = json_decode(Crypt::decryptString($cursor), true, 512, JSON_THROW_ON_ERROR);
        } catch (Throwable) {
            return null;
        }
        if (! is_array($decoded) || array_keys($decoded) !== ['contractId', 'actorId', 'issuedAt', 'ncrId']
            || $decoded['contractId'] !== $contractId || $decoded['actorId'] !== $actorId
            || ! is_string($decoded['issuedAt']) || $decoded['issuedAt'] === '' || strlen($decoded['issuedAt']) > 40
            || ! is_string($decoded['ncrId']) || ! Str::isUuid($decoded['ncrId'])) {
            return null;
        }

        try {
            Carbon::parse($decoded['issuedAt']);
        } catch (Throwable) {
            return null;
        }

        return ['issuedAt' => $decoded['issuedAt'], 'ncrId' => $decoded['ncrId']];
    }

    private function encodeCursor(string $contractId, string $actorId, string $issuedAt, string $ncrId): string
    {
        return Crypt::encryptString(json_encode([
            'contractId' => $contractId,
            'actorId' => $actorId,
            'issuedAt' => $issuedAt,
            'ncrId' => $ncrId,
        ], JSON_THROW_ON_ERROR));
    }

    /** @return list<array{kind:'ncr'|'response'|'decision',fileVersionId:string}> */
    private function evidence(string $json, string $kind, SiteContractSnapshot $contract, string $ownerRecordType, string $ownerRecordId, int $ownerBusinessVersion, string $ownerCompanyId): array
    {
        $refs = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($refs)) {
            return [];
        }
        $evidence = [];
        foreach ($refs as $ref) {
            $fileVersionId = is_array($ref) ? ($ref['fileVersionId'] ?? null) : null;
            $owner = is_array($ref) ? ($ref['owningBusinessVersion'] ?? null) : null;
            if (is_string($fileVersionId) && Str::isUuid($fileVersionId) && is_array($owner)
                && ($owner['recordType'] ?? null) === $ownerRecordType && ($owner['recordId'] ?? null) === $ownerRecordId
                && (int) ($owner['businessVersion'] ?? 0) === $ownerBusinessVersion
                && $this->versions->findOriginalVersionForExactOwnerScope($fileVersionId, $contract->projectId, $ownerCompanyId, $contract->id, $ownerRecordType, $ownerRecordId, $ownerBusinessVersion) !== null) {
                $evidence[] = ['kind' => $kind, 'fileVersionId' => $fileVersionId];
            }
        }

        return $evidence;
    }

    private function active(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available' && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /**
     * @param  list<string>  $states
     * @param  list<string>  $disciplines
     */
    private function canReadAnyState(string $actorId, string $companyId, SiteContractSnapshot $contract, array $states, array $disciplines): bool
    {
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        foreach ($states as $state) {
            foreach ($disciplines as $discipline) {
                $contractorCanRead = $companyId === $contract->awardedCompanyId
                    && $this->access->allows(new ScopedAccessRequest($actorId, 'site.ncr.read', $scope, AppointmentRequirement::None, now(), ['contractor-site-manager'], phase: 'Execution', discipline: $discipline, recordState: $state));
                $ownerCanRead = $companyId === $contract->ownerCompanyId
                    && $this->access->allows(new ScopedAccessRequest($actorId, 'site.ncr.read', $scope, AppointmentRequirement::None, now(), ['owner-administrator', 'owner-ceo', 'owner-project-manager'], phase: 'Execution', discipline: $discipline, recordState: $state));
                $appointedConsultantCanRead = $this->access->allows(new ScopedAccessRequest($actorId, 'site.ncr.read', $scope, AppointmentRequirement::Execution, now(), ['execution-resident-engineer', 'execution-site-engineer'], phase: 'Execution', discipline: $discipline, recordState: $state));
                if ($contractorCanRead || $ownerCanRead || $appointedConsultantCanRead) {
                    return true;
                }
            }
        }

        return false;
    }

    private function canChangeDeadline(string $actorId, string $companyId, SiteContractSnapshot $contract, string $discipline): bool
    {
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        if ($companyId === $contract->ownerCompanyId && $this->access->allows(new ScopedAccessRequest(
            $actorId,
            'site.ncr.deadline.change',
            $scope,
            AppointmentRequirement::None,
            now(),
            ['owner-administrator', 'owner-ceo', 'owner-project-manager'],
            phase: 'Execution',
            discipline: $discipline,
            recordState: 'open',
        ))) {
            return true;
        }

        return $this->contracts->activeExecutionAppointmentId($companyId, $contract->projectId, $contract->id, now()) !== null
            && $this->access->allows(new ScopedAccessRequest(
                $actorId,
                'site.ncr.deadline.change',
                $scope,
                AppointmentRequirement::Execution,
                now(),
                ['execution-resident-engineer'],
                phase: 'Execution',
                discipline: $discipline,
                recordState: 'open',
            ));
    }
}
