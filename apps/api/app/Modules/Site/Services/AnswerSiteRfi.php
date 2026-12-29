<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use App\Support\Json;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Issues one immutable Design-consultant answer. This command intentionally has no acceptance or payment outcome. */
final readonly class AnswerSiteRfi
{
    private const RESPONDER_ROLES = ['consultant-discipline-engineer'];

    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private ApprovedDesignRevisionReader $design, private FileVersionRepository $files, private SiteRfiRepository $rfis, private RecordSiteNotification $notifications) {}

    /** @param array{command_id:string,rfi_id:string,contract_id:string,business_version:int,answer_id:string,answer:string,requires_reinspection:bool,attachment_file_version_ids:list<string>} $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;
            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
                || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
                return ['status' => 'inaccessible'];
            }
            $rfi = $this->rfis->rfiForUpdate($input['rfi_id']);
            $drawingRefs = $rfi === null ? null : json_decode((string) $rfi->drawing_refs, true);
            if ($rfi === null || $rfi->contract_id !== $contract->id || $rfi->project_id !== $contract->projectId
                || ! is_array($drawingRefs) || count($drawingRefs) !== 1 || ! is_array($drawingRefs[0])
                || ($drawingRefs[0]['recordType'] ?? null) !== 'shop-drawing' || ! is_string($drawingRefs[0]['recordId'] ?? null)
                || ! is_int($drawingRefs[0]['businessVersion'] ?? null)) {
                return ['status' => 'source-changed'];
            }
            $drawing = $this->rfis->contractorDrawing($drawingRefs[0]['recordId']);
            if ($drawing === null || $drawing->project_id !== $contract->projectId || $drawing->contract_id !== $contract->id
                || $drawing->contractor_company_id !== $contract->awardedCompanyId || $drawing->status !== 'approved-for-field'
                || $drawing->discipline === null || (int) $drawing->contract_business_version !== $contract->businessVersion
                || (int) $drawing->business_version !== $drawingRefs[0]['businessVersion']) {
                return ['status' => 'source-changed'];
            }
            if (! $this->access->allows(new ScopedAccessRequest($actor->id, 'site.rfi.respond', ScopedGrantScope::project($contract->projectId), AppointmentRequirement::Design, now(), self::RESPONDER_ROLES, phase: 'Execution', discipline: $drawing->discipline, recordState: 'routed'))) {
                return ['status' => 'denied'];
            }
            $fingerprint = hash('sha256', json_encode(['actorId' => $actor->id, 'commandType' => 'site.rfi.respond', 'command' => $input], JSON_THROW_ON_ERROR));
            $isNewCommandSource = $rfi->state === 'routed' && (int) $rfi->business_version === $input['business_version'];
            $isReplayCommandSource = $rfi->state === 'answered' && (int) $rfi->business_version === $input['business_version'] + 1;
            if (! $isNewCommandSource && ! $isReplayCommandSource) {
                return ['status' => 'source-changed'];
            }
            $revision = $this->design->findCurrentApprovedByRevision($contract->projectId, $drawing->design_revision_id, (int) $drawing->design_revision_business_version);
            $attachments = $this->attachments($input['attachment_file_version_ids'], $contract->projectId, $contract->id, $actor->id, $actor->company_id, $input['answer_id']);
            if ($revision === null || $revision->drawingId !== $drawing->design_drawing_id || $attachments === null) {
                return ['status' => 'source-changed'];
            }
            $prior = $this->rfis->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                $answer = $this->rfis->answer($rfi->id);
                $attachmentRefs = array_map(static fn (FileVersionMetadata $file): array => $file->evidenceRef, $attachments);
                if ($prior->action !== 'answer' || $prior->rfi_id !== $rfi->id || ! $isReplayCommandSource || $prior->actor_customer_account_id !== $actor->id
                    || ! hash_equals($prior->command_fingerprint, $fingerprint) || $answer === null
                    || $answer->id !== $input['answer_id'] || $answer->responded_by_customer_account_id !== $actor->id
                    || $answer->answer !== $input['answer'] || (bool) $answer->requires_reinspection !== $input['requires_reinspection']
                    || $answer->design_drawing_id !== $revision->drawingId || $answer->design_revision_id !== $revision->revisionId
                    || (int) $answer->design_revision_business_version !== $revision->businessVersion
                    || $answer->design_file_version_id !== $revision->fileVersionId
                    || ! Json::sameValue(json_decode((string) $answer->attachment_refs, true), $attachmentRefs)
                    || (int) $answer->business_version !== 1) {
                    return ['status' => 'retry-conflict'];
                }

                $result = $this->historical($prior->result);
                if (! Json::sameValue($result['record_ref'] ?? null, ['recordType' => 'site-rfi', 'recordId' => $rfi->id, 'businessVersion' => $input['business_version'] + 1])
                    || ! Json::sameValue($result['answerRef'] ?? null, ['recordType' => 'site-rfi-answer', 'recordId' => $input['answer_id'], 'businessVersion' => 1])) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            if (! $isNewCommandSource) {
                return ['status' => 'source-changed'];
            }
            $at = now();
            $eventId = (string) Str::uuid();
            if (! $this->rfis->markRfiState($rfi, 'answered', $input['business_version'] + 1, $at)) {
                throw new RuntimeException('The Site RFI changed while being answered.');
            }
            $this->rfis->createAnswer(['id' => $input['answer_id'], 'rfi_id' => $rfi->id, 'answer' => $input['answer'], 'requires_reinspection' => $input['requires_reinspection'], 'design_drawing_id' => $revision->drawingId, 'design_revision_id' => $revision->revisionId, 'design_revision_business_version' => $revision->businessVersion, 'design_file_version_id' => $revision->fileVersionId, 'attachment_refs' => json_encode(array_map(static fn (FileVersionMetadata $file): array => $file->evidenceRef, $attachments), JSON_THROW_ON_ERROR), 'responded_by_customer_account_id' => $actor->id, 'responded_by_company_id' => $actor->company_id, 'issued_at' => $at, 'business_version' => 1, 'created_at' => $at]);
            $result = ['outcome' => 'committed', 'state' => 'answered', 'record_ref' => ['recordType' => 'site-rfi', 'recordId' => $rfi->id, 'businessVersion' => $input['business_version'] + 1], 'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => $input['answer_id'], 'businessVersion' => 1]];
            $source = ['record_type' => 'site.rfi', 'record_id' => $rfi->id, 'business_version' => $input['business_version'] + 1];
            $targetPath = '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'#site-rfi-'.$rfi->id;
            $this->rfis->createCommand(['command_id' => $input['command_id'], 'rfi_id' => $rfi->id, 'action' => 'answer', 'actor_customer_account_id' => $actor->id, 'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at]);
            $this->rfis->appendAudit(['id' => (string) Str::uuid(), 'action' => 'site.rfi.answer', 'actor_customer_account_id' => $actor->id, 'company_id' => $actor->company_id, 'project_id' => $contract->projectId, 'record_id' => $input['answer_id'], 'metadata' => json_encode(['rfiId' => $rfi->id, 'designRevisionId' => $revision->revisionId, 'designRevisionBusinessVersion' => $revision->businessVersion, 'requiresReinspection' => $input['requires_reinspection']], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
            $this->rfis->appendOutboxMessage($this->outbox($eventId, $contract->projectId, $actor->id, $actor->company_id, $input['command_id'], $rfi->id, $input['business_version'] + 1, $at));
            $this->rfis->appendOutboxMessage($this->inAppNotificationOutbox($eventId, $contract->projectId, $contract->id, $contract->businessVersion, $actor->company_id, $rfi->id, $input['business_version'] + 1, $rfi->submitted_by_customer_account_id, $drawing->discipline, $targetPath, $at));
            $this->rfis->appendOutboxMessage($this->projectNotificationOutbox($eventId, $contract->projectId, $contract->id, $actor->company_id, $rfi->id, $input['business_version'] + 1, $rfi->submitted_by_customer_account_id, $at));
            $this->notifications->record(
                $eventId, $rfi->submitted_by_customer_account_id, $contract->projectId, $contract->id, 'approved',
                'A response was issued for your Site RFI.', $targetPath, 'site.rfi.read', false, $drawing->discipline, $at, $source,
                'rfi-response-issued',
            );

            return ['status' => 'answered', 'result' => $result];
        }, 3);
    }

    /**
     * @param  list<string>  $ids
     * @return list<FileVersionMetadata>|null
     */
    private function attachments(array $ids, string $projectId, string $contractId, string $actorId, string $companyId, string $answerId): ?array
    {
        if (count($ids) !== count(array_unique($ids))) {
            return null;
        } $result = [];
        foreach ($ids as $id) {
            $file = $this->files->findOriginalVersionForOwner($id, $projectId, $companyId, 'site-rfi-answer', $answerId, 1, $contractId);
            $scope = $file?->evidenceRef['scope'] ?? null;
            $owner = $file?->evidenceRef['owningBusinessVersion'] ?? null;
            if ($file === null || $file->uploaderActorId !== $actorId || ! is_array($scope) || ! is_array($owner) || ($scope['projectId'] ?? null) !== $projectId || ($scope['companyId'] ?? null) !== $companyId || ($scope['contractId'] ?? null) !== $contractId || ($owner['recordType'] ?? null) !== 'site-rfi-answer' || ($owner['recordId'] ?? null) !== $answerId || (int) ($owner['businessVersion'] ?? 0) !== 1) {
                return null;
            } $result[] = $file;
        }

        return $result;
    }

    /** @return array<string,mixed> */
    private function historical(string $result): array
    {
        $value = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($value)) {
            throw new RuntimeException('Invalid persisted Site RFI result.');
        } $value['outcome'] = 'historical-result';

        return $value;
    }

    /** @return array<string,mixed> */
    private function outbox(string $eventId, string $projectId, string $actorId, string $companyId, string $commandId, string $rfiId, int $version, Carbon $at): array
    {
        $ref = ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => $version];
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $ref, 'scope' => ['projectId' => $projectId], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => 'consultant-discipline-engineer'], 'correlationId' => (string) Str::uuid(), 'causationId' => $commandId, 'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.rfi.answer', 'result' => $ref, 'evidenceRefs' => []]];

        return ['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => 'site.rfi', 'aggregate_id' => $rfiId, 'scope_company_id' => $companyId, 'scope_project_id' => $projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at];
    }

    /** @return array<string,mixed> */
    private function inAppNotificationOutbox(string $sourceEventKey, string $projectId, string $contractId, int $contractBusinessVersion, string $companyId, string $rfiId, int $rfiBusinessVersion, string $recipientAccountId, string $discipline, string $targetPath, Carbon $at): array
    {
        return [
            'id' => (string) Str::uuid(),
            'event_id' => (string) Str::uuid(),
            'event_type' => 'communications.in-app.requested',
            'schema_version' => 1,
            'aggregate_type' => 'site.rfi',
            'aggregate_id' => $rfiId,
            'scope_company_id' => $companyId,
            'scope_project_id' => $projectId,
            'payload' => json_encode(['in_app_notification' => [
                'source_event_key' => $sourceEventKey,
                'recipient_account_id' => $recipientAccountId,
                'project_id' => $projectId,
                'contract_id' => $contractId,
                'contract_business_version' => $contractBusinessVersion,
                'source' => ['record_type' => 'site.rfi', 'record_id' => $rfiId, 'business_version' => $rfiBusinessVersion],
                'category' => 'approved',
                'title' => 'A response was issued for your Site RFI.',
                'system_notice_code' => 'rfi-response-issued',
                'target_path' => $targetPath,
                'required_permission_id' => 'site.rfi.read',
                'requires_execution_appointment' => false,
                'discipline' => $discipline,
                'record_state' => 'answered',
            ]], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ];
    }

    /** @return array<string,mixed> */
    private function projectNotificationOutbox(string $sourceEventId, string $projectId, string $contractId, string $companyId, string $rfiId, int $rfiBusinessVersion, string $recipientAccountId, Carbon $at): array
    {
        return [
            'id' => (string) Str::uuid(),
            'event_id' => (string) Str::uuid(),
            'event_type' => 'communications.project-notification.requested',
            'schema_version' => 1,
            'aggregate_type' => 'site.rfi',
            'aggregate_id' => $rfiId,
            'scope_company_id' => $companyId,
            'scope_project_id' => $projectId,
            'payload' => json_encode(['project_notification' => [
                'source_type' => SiteRfiAnswerProjectNotificationResolver::SOURCE_TYPE,
                'source_event_id' => $sourceEventId,
                'project_id' => $projectId,
                'contract_id' => $contractId,
                'recipient_account_id' => $recipientAccountId,
                'source_record_id' => $rfiId,
                'source_business_version' => $rfiBusinessVersion,
            ]], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ];
    }
}
