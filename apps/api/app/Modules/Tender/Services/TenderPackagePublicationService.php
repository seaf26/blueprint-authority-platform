<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineFreezeRepository;
use App\Modules\Foundation\Authorization\ActionAuthorizationRequest;
use App\Modules\Foundation\Authorization\ActionScope;
use App\Modules\Foundation\Authorization\CurrentActionExecutionGuard;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use App\Modules\Projects\Repositories\Contracts\ProjectDocumentRepository;
use App\Modules\Tender\Access\TenderAccess;
use App\Modules\Tender\Models\TenderPrequalificationConfiguration;
use App\Modules\Tender\Repositories\Contracts\TenderPackageRepository;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final readonly class TenderPackagePublicationService
{
    private const PUBLISHER_ROLE = 'owner-procurement-manager';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private CurrentActionExecutionGuard $actionGuard,
        private ProjectReadReferenceReader $projects,
        private DesignDisciplineFreezeRepository $designReadiness,
        private TenderPackageRepository $packages,
        private ProjectDocumentRepository $projectDocuments,
        private ScopedAccessGrantService $grants,
    ) {}

    /**
     * @param  array{command_id:string,work_field_id:string,scope:array{kind:string,section_refs:list<string>},boq_file_version_id:?string,penalty_rules_file_version_id?:string|null,condition_file_version_ids:list<string>,specification_file_version_ids:list<string>,proposed_penalty_text:string,bid_bond_required:bool,bid_bond_requirement_text:?string,required_evidence_formats:array<string,list<string>>,required_evidence_expiry:array<string,bool>,prequalification:array{initial_deadline:string,resubmission_deadline:string,resubmission_rule:string},bid_deadline:string,opening_at:string,alternatives_allowed?:bool}  $input
     * @return array{status:string,record:array<string,mixed>|null,blockers?:list<array<string,mixed>>}
     */
    public function publish(User $user, string $projectId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($actor === null || $project === null) {
            return ['status' => 'inaccessible', 'record' => null];
        }
        $role = $this->publisherRole($user, $projectId);
        if ($role === null || $actor->company_id !== $project->ownerCompanyId) {
            return ['status' => 'denied', 'record' => null];
        }
        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'work_field_id' => $input['work_field_id'],
            'scope' => $input['scope'],
            'boq_file_version_id' => $input['boq_file_version_id'],
            'penalty_rules_file_version_id' => $input['penalty_rules_file_version_id'] ?? null,
            'condition_file_version_ids' => $input['condition_file_version_ids'],
            'specification_file_version_ids' => $input['specification_file_version_ids'],
            'proposed_penalty_text' => $input['proposed_penalty_text'],
            'bid_bond_required' => $input['bid_bond_required'],
            'bid_bond_requirement_text' => $input['bid_bond_requirement_text'],
            'required_evidence_formats' => $input['required_evidence_formats'],
            'required_evidence_expiry' => $input['required_evidence_expiry'],
            'prequalification' => $input['prequalification'],
            'bid_deadline' => $input['bid_deadline'],
            'opening_at' => $input['opening_at'],
            'alternatives_allowed' => $input['alternatives_allowed'] ?? false,
        ], JSON_THROW_ON_ERROR));
        $outcome = null;
        $authorization = $this->actionGuard->execute(
            new ActionAuthorizationRequest('tender.publish', new ActionScope($projectId, $project->ownerCompanyId), $input['command_id']),
            function () use (&$outcome, $user, $actor, $projectId, $input, $fingerprint, $role): void {
                $outcome = DB::transaction(function () use ($user, $actor, $projectId, $input, $fingerprint, $role): array {
                    $project = $this->packages->projectForUpdate($projectId);
                    $currentActor = $this->authority->customerAccountFor($user);
                    if ($project === null || $currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                        || $project['owner_company_id'] !== $actor->company_id || $this->publisherRole($user, $projectId) !== $role) {
                        return ['status' => 'denied', 'record' => null];
                    }
                    $prior = $this->packages->commandForUpdate($input['command_id']);
                    if ($prior !== null) {
                        return $prior['actor_customer_account_id'] === $actor->id && hash_equals($prior['command_fingerprint'], $fingerprint)
                            ? ['status' => 'replayed', 'record' => json_decode($prior['result'], true, 512, JSON_THROW_ON_ERROR)]
                            : ['status' => 'retry-conflict', 'record' => null];
                    }
                    if (! $this->packages->activeWorkFieldForUpdate($input['work_field_id'])) {
                        return ['status' => 'blocked', 'record' => null, 'blockers' => [['type' => 'work-field-unavailable']]];
                    }
                    $readiness = $this->designReadiness->readinessForTenderPublication($projectId);
                    $blockers = array_merge(
                        $this->packageBlockers($readiness, $projectId, $input),
                        $this->prequalificationWindowBlockers($input['prequalification'], $input['bid_deadline'], $input['opening_at']),
                    );
                    if ($blockers !== []) {
                        return ['status' => 'blocked', 'record' => null, 'blockers' => $blockers];
                    }
                    $pins = $this->packagePins($readiness, $projectId, $input);
                    $available = $this->packages->controlledFileVersionsForUpdate($projectId, array_column($pins, 'file_version_id'));
                    $missing = array_values(array_filter($pins, static fn (array $pin): bool => ! isset($available[$pin['file_version_id']])));
                    if ($missing !== []) {
                        return ['status' => 'blocked', 'record' => null, 'blockers' => array_map(static fn (array $pin): array => ['type' => 'file-version-unavailable', 'fileVersionId' => $pin['file_version_id'], 'kind' => $pin['kind']], $missing)];
                    }
                    $sourcePins = array_values(array_filter($pins, static fn (array $pin): bool => in_array($pin['kind'], ['boq', 'conditions', 'specifications', 'penaltyRules'], true)));
                    $registeredSources = $this->projectDocuments->currentTenderSourcesForUpdate($projectId, array_column($sourcePins, 'file_version_id'));
                    $unregistered = array_values(array_filter($sourcePins, static function (array $pin) use ($registeredSources): bool {
                        $source = $registeredSources[$pin['file_version_id']] ?? null;

                        return $source === null || $source['kind'] !== $pin['kind'];
                    }));
                    if ($unregistered !== []) {
                        return ['status' => 'blocked', 'record' => null, 'blockers' => array_map(static fn (array $pin): array => ['type' => 'project-document-version-not-current', 'fileVersionId' => $pin['file_version_id'], 'kind' => $pin['kind']], $unregistered)];
                    }
                    foreach ($pins as &$pin) {
                        $source = $registeredSources[$pin['file_version_id']] ?? $available[$pin['file_version_id']];
                        $pin['source_ref'] = [
                            'recordType' => $source['owning_record_type'],
                            'recordId' => $source['owning_record_id'],
                            'businessVersion' => (int) $source['owning_business_version'],
                        ];
                    }
                    unset($pin);

                    $issued = $this->packages->issue([
                        'project_id' => $projectId,
                        'work_field_id' => $input['work_field_id'],
                        'company_id' => $actor->company_id,
                        'actor_id' => $actor->id,
                        'role_reference' => $role,
                        'command_id' => $input['command_id'],
                        'fingerprint' => $fingerprint,
                        'scope' => $input['scope'],
                        'freeze_refs' => $readiness['freezeRefs'],
                        'file_versions' => $pins,
                        'proposed_penalty_text' => $input['proposed_penalty_text'],
                        'bid_bond_required' => $input['bid_bond_required'],
                        'bid_bond_requirement_text' => $input['bid_bond_requirement_text'],
                        'required_evidence_formats' => $input['required_evidence_formats'],
                        'required_evidence_expiry' => $input['required_evidence_expiry'],
                        'prequalification' => $input['prequalification'] + ['clarification_deadline' => null],
                        'bid_deadline' => $input['bid_deadline'],
                        'opening_at' => $input['opening_at'],
                        'alternatives_allowed' => $input['alternatives_allowed'] ?? false,
                    ]);
                    $packageId = $issued['record']['recordId'] ?? null;
                    if (is_string($packageId)) {
                        TenderAccess::applyIntent($projectId, $actor->company_id, $actor->id, $input['command_id'], $packageId);
                        // Owner decision 2026-12-18: the publisher can open and run the tender straight away.
                        $this->grants->issueTenderPublisherGrant($actor->id, $role, $projectId, $packageId, request()->ip() ?? '127.0.0.1');
                        // Spec 369 part 2: the company's team gets its access here by itself.
                        \App\Modules\IdentityAccess\Services\TeamAccessSync::later((string) $actor->company_id);
                    }

                    return ['status' => 'published', 'record' => $issued];
                });
            },
        );

        return ! $authorization->allowed || $outcome === null ? ['status' => 'denied', 'record' => null] : $outcome;
    }

    /** @param array{ready:bool,missing:list<string>,freezeRefs:list<array<string,mixed>>,packages:list<array<string,mixed>>} $readiness
     * @param  array{scope:array{kind:string,section_refs:list<string>},boq_file_version_id:?string,penalty_rules_file_version_id?:string|null,condition_file_version_ids:list<string>,specification_file_version_ids:list<string>,proposed_penalty_text:string,bid_bond_required:bool,bid_bond_requirement_text:?string,required_evidence_formats:array<string,list<string>>,required_evidence_expiry:array<string,bool>,prequalification:array{initial_deadline:string,resubmission_deadline:string,resubmission_rule:string},bid_deadline:string,opening_at:string}  $input
     * @return list<array<string,mixed>>
     */
    private function packageBlockers(array $readiness, string $projectId, array $input): array
    {
        $blockers = [];
        foreach ($readiness['missing'] as $discipline) {
            $blockers[] = ['type' => 'design-freeze-not-current', 'discipline' => $discipline];
        }
        if (! $readiness['ready'] && $readiness['missing'] === []) {
            $blockers[] = ['type' => 'design-freeze-not-current', 'discipline' => 'unknown'];
        }
        if ($input['boq_file_version_id'] === null) {
            $blockers[] = ['type' => 'boq-file-version-required'];
        }
        if ($input['condition_file_version_ids'] === []) {
            $blockers[] = ['type' => 'conditions-file-versions-required'];
        }
        if ($input['specification_file_version_ids'] === []) {
            $blockers[] = ['type' => 'specification-file-versions-required'];
        }
        if ($input['bid_bond_required'] !== ($input['bid_bond_requirement_text'] !== null)) {
            $blockers[] = ['type' => 'bid-bond-requirement-incomplete'];
        }
        $requiredKinds = TenderPrequalificationConfiguration::requiredEvidenceKindsFor($input['bid_bond_required']);
        $formatKinds = array_keys($input['required_evidence_formats']);
        sort($requiredKinds);
        sort($formatKinds);
        if ($requiredKinds !== $formatKinds || $this->evidenceFormatsAreInvalid($input['required_evidence_formats'])) {
            $blockers[] = ['type' => 'prequalification-evidence-formats-incomplete'];
        }
        if (TenderPrequalificationConfiguration::expiryRequirementsFor($requiredKinds, $input['required_evidence_expiry']) === null) {
            $blockers[] = ['type' => 'prequalification-evidence-expiry-requirements-incomplete'];
        }
        if ($input['scope']['kind'] === 'sections'
            && (count($input['scope']['section_refs']) !== 1
                || trim($input['scope']['section_refs'][0]) === ''
                || mb_strlen($input['scope']['section_refs'][0]) > 128)) {
            $blockers[] = ['type' => 'section-ref-invalid'];
        }
        foreach ($this->duplicatePackagePinIds($readiness, $projectId, $input) as $fileVersionId) {
            $blockers[] = ['type' => 'file-version-duplicated', 'fileVersionId' => $fileVersionId];
        }

        return $blockers;
    }

    /** @param array{freezeRefs:list<array<string,mixed>>} $readiness
     * @param  array{boq_file_version_id:?string,penalty_rules_file_version_id?:string|null,condition_file_version_ids:list<string>,specification_file_version_ids:list<string>}  $input
     * @return list<string>
     */
    private function duplicatePackagePinIds(array $readiness, string $projectId, array $input): array
    {
        $counts = [];
        foreach ($this->packagePins($readiness, $projectId, $input) as $pin) {
            $fileVersionId = $pin['file_version_id'];
            $counts[$fileVersionId] = ($counts[$fileVersionId] ?? 0) + 1;
        }
        $duplicates = array_keys(array_filter($counts, static fn (int $count): bool => $count > 1));
        sort($duplicates);

        return $duplicates;
    }

    /** @param array<string,list<string>> $formats */
    private function evidenceFormatsAreInvalid(array $formats): bool
    {
        if ($formats === [] || count($formats) > count(TenderPrequalificationConfiguration::BASE_REQUIRED_EVIDENCE_KINDS) + 1) {
            return true;
        }

        foreach ($formats as $mimeTypes) {
            if ($mimeTypes === [] || count($mimeTypes) !== count(array_unique($mimeTypes))) {
                return true;
            }
            foreach ($mimeTypes as $mimeType) {
                if (preg_match('~^[A-Za-z0-9!#$&^_.+-]+/[A-Za-z0-9!#$&^_.+-]+$~D', $mimeType) !== 1) {
                    return true;
                }
            }
        }

        return false;
    }

    /** @param array{initial_deadline:string,resubmission_deadline:string,clarification_deadline?:string|null} $windows
     * @return list<array<string,string>>
     */
    private function prequalificationWindowBlockers(array $windows, string $bidDeadline, string $openingAt): array
    {
        $initial = CarbonImmutable::parse($windows['initial_deadline']);
        $resubmission = CarbonImmutable::parse($windows['resubmission_deadline']);
        $bidClose = CarbonImmutable::parse($bidDeadline);
        $opening = CarbonImmutable::parse($openingAt);
        $clarification = isset($windows['clarification_deadline']) ? CarbonImmutable::parse($windows['clarification_deadline']) : null;
        if ($initial->isAfter(now()) && $resubmission->isAfter($initial)
            && $bidClose->isAfter($resubmission) && $opening->isAfter($bidClose)
            && ($clarification === null || ($clarification->isAfter(now()) && $bidClose->isAfter($clarification)))) {
            return [];
        }

        return [['type' => 'invalid-prequalification-window']];
    }

    /** @param array{freezeRefs:list<array<string,mixed>>} $readiness
     * @param  array{boq_file_version_id:?string,penalty_rules_file_version_id?:string|null,condition_file_version_ids:list<string>,specification_file_version_ids:list<string>}  $input
     * @return list<array{file_version_id:string,kind:string,source_ref:array<string,mixed>}>
     */
    private function packagePins(array $readiness, string $projectId, array $input): array
    {
        $pins = [];
        if ($input['boq_file_version_id'] !== null) {
            $pins[] = ['file_version_id' => $input['boq_file_version_id'], 'kind' => 'boq', 'source_ref' => []];
        }
        if (($input['penalty_rules_file_version_id'] ?? null) !== null) {
            $pins[] = ['file_version_id' => $input['penalty_rules_file_version_id'], 'kind' => 'penaltyRules', 'source_ref' => []];
        }
        foreach ($input['condition_file_version_ids'] as $fileVersionId) {
            $pins[] = ['file_version_id' => $fileVersionId, 'kind' => 'conditions', 'source_ref' => []];
        }
        foreach ($input['specification_file_version_ids'] as $fileVersionId) {
            $pins[] = ['file_version_id' => $fileVersionId, 'kind' => 'specifications', 'source_ref' => []];
        }
        foreach ($readiness['freezeRefs'] as $freeze) {
            foreach ($freeze['includedRevisions'] as $revision) {
                $pins[] = ['file_version_id' => $revision['fileVersionId'], 'kind' => 'drawing', 'source_ref' => [
                    'discipline' => $freeze['discipline'],
                    'designPackageId' => $freeze['package']['recordId'],
                    'designBusinessVersion' => $freeze['package']['businessVersion'],
                    'revisionId' => $revision['revisionId'],
                    'revisionBusinessVersion' => $revision['businessVersion'],
                ]];
            }
        }

        return $pins;
    }

    private function publisherRole(User $user, string $projectId): ?string
    {
        return $this->authority->roleForProjectAction(
            $user,
            'tender.publish',
            $projectId,
            AppointmentRequirement::None,
            [self::PUBLISHER_ROLE],
            phase: 'Tender',
        ) === self::PUBLISHER_ROLE ? self::PUBLISHER_ROLE : null;
    }
}
