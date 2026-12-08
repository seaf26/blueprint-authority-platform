<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteDailyReportRepository;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Voice notes recorded by the Contractor's site engineer for an inspection request or a daily report (spec 302).
 *
 * A note can only be added before the record is sent (inspection request not yet submitted, daily report still a draft),
 * by the same person who sends it. Afterwards anyone who may read the record may listen to its notes; nobody can add,
 * change or delete a note on a sent record.
 */
final readonly class SiteVoiceNotes
{
    public const RECORD_TYPES = ['inspection-request', 'daily-report'];

    /** Media types browsers record in (Chrome/Android: WebM-Opus, Safari: MP4-AAC), as the server detects them. */
    public const MEDIA_TYPES = [
        'audio/webm', 'video/webm', 'audio/ogg', 'audio/mp4', 'video/mp4', 'audio/x-m4a', 'audio/aac', 'audio/mpeg', 'audio/wav', 'audio/x-wav',
    ];

    public const MAX_NOTES_PER_RECORD = 3;

    /** @var array<string,string> */
    private const OWNER_TYPES = ['inspection-request' => 'ir-voice-note', 'daily-report' => 'daily-report-voice-note'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteInspectionSubmissionOptions $inspectionOptions,
        private SiteInspectionRepository $inspections,
        private SiteDailyReportRepository $reports,
        private ReadScopedSiteInspection $inspectionRead,
        private ReadScopedDailyProgressReport $reportRead,
        private UploadScopedEvidenceFileVersion $uploads,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function upload(User $user, string $contractId, string $recordType, string $recordId, string $commandId, UploadedFile $file): array
    {
        if (! in_array($file->getMimeType(), self::MEDIA_TYPES, true)) {
            return ['status' => 'invalid-file'];
        }
        $source = $this->uploadSource($user, $contractId, $recordType, $recordId);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        if ($this->noteCount($source['projectId'], $contractId, $recordType, $recordId, $source['actorId']) >= self::MAX_NOTES_PER_RECORD) {
            return ['status' => 'limit-reached'];
        }

        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $source['actorId'],
            uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'],
            owningRecordType: self::OWNER_TYPES[$recordType],
            owningRecordId: $recordId,
            businessVersion: 1,
            stillAuthorized: fn (bool $isReplay): bool => $this->uploadSource($user, $contractId, $recordType, $recordId) !== null,
            scopeCompanyId: $source['companyId'],
            scopeContractId: $contractId,
            evidenceKind: 'voice-note',
            commandContext: ['contractId' => $contractId, 'recordType' => $recordType, 'recordId' => $recordId],
        ));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record],
            'replayed' => ['status' => 'replayed', 'result' => $upload->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'denied'],
        };
    }

    /** @return array{status:string,notes?:list<array{fileVersionId:string,mediaType:string,recordedAt:string}>} */
    public function list(User $user, string $contractId, string $recordType, string $recordId): array
    {
        $owner = $this->readableOwner($user, $contractId, $recordType, $recordId);
        if ($owner === null) {
            return ['status' => 'inaccessible'];
        }

        $notes = $this->noteRows($owner['projectId'], $contractId, $recordType, $recordId, $owner['actorId'])
            ->map(fn (stdClass $row): array => [
                'fileVersionId' => (string) $row->file_version_id,
                'mediaType' => (string) $row->media_type,
                'recordedAt' => (string) $row->server_recorded_at,
            ])->values()->all();

        return ['status' => 'ready', 'notes' => $notes];
    }

    /** @return array{status:string,mediaType?:string,stream?:resource,bytes?:int} */
    public function open(User $user, string $contractId, string $recordType, string $recordId, string $fileVersionId): array
    {
        $owner = $this->readableOwner($user, $contractId, $recordType, $recordId);
        if ($owner === null || $this->versions->findOriginalVersionForOwner(
            $fileVersionId, $owner['projectId'], $owner['companyId'], self::OWNER_TYPES[$recordType], $recordId, 1, $contractId,
        ) === null) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->privateFiles->findOriginal($fileVersionId, $owner['projectId']);
        if ($metadata === null || ! in_array($metadata['media_type'], self::MEDIA_TYPES, true)) {
            return ['status' => 'inaccessible'];
        }
        $stream = $this->objects->open($metadata['object_version_id'], $metadata['checksum_sha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        $bytes = PrivateEvidenceStreamCompletion::expectedBytes($stream);
        if ($bytes === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        // A WebM file recorded without video is still detected as video/webm; tell the player it is audio.
        $mediaType = match ($metadata['media_type']) {
            'video/webm' => 'audio/webm',
            'video/mp4' => 'audio/mp4',
            default => (string) $metadata['media_type'],
        };

        return ['status' => 'ready', 'mediaType' => $mediaType, 'stream' => $stream, 'bytes' => $bytes];
    }

    /** @return array{actorId:string,companyId:string,projectId:string}|null */
    private function uploadSource(User $user, string $contractId, string $recordType, string $recordId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || ! $this->siteIsAvailable($contract) || $account->company_id !== $contract->awardedCompanyId) {
            return null;
        }

        if ($recordType === 'inspection-request') {
            // Only before the request is sent, and only by someone who may send one on this contract.
            if ($this->inspections->inspection($recordId) !== null || $this->inspectionOptions->list($user, $contractId)['status'] !== 'ready') {
                return null;
            }
        } else {
            $report = $this->reports->report($recordId);
            if ($report !== null && ($report->state !== 'draft' || $report->author_customer_account_id !== $account->id || $report->contract_id !== $contractId)) {
                return null;
            }
            if ($this->contracts->completedCurrentHandoverForSite($contractId, $contract->businessVersion) === null
                || ! $this->access->allows(new ScopedAccessRequest($account->id, 'site.daily-report.submit', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), ['contractor-site-engineer'], phase: 'Execution', recordState: 'draft'))) {
                return null;
            }
        }

        return ['actorId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId];
    }

    /**
     * The record's sender, when the user may read the sent record. The sender may always hear their own notes.
     *
     * @return array{actorId:string,companyId:string,projectId:string}|null
     */
    private function readableOwner(User $user, string $contractId, string $recordType, string $recordId): ?array
    {
        $contract = $this->contracts->contractForSite($contractId);
        if (! $this->siteIsAvailable($contract)) {
            return null;
        }

        $account = $this->authority->customerAccountFor($user);
        $isSender = fn (string $senderId, string $senderCompanyId): bool => $account !== null
            && $account->id === $senderId && $account->company_id === $senderCompanyId && $senderCompanyId === $contract->awardedCompanyId;

        if ($recordType === 'inspection-request') {
            $inspection = $this->inspections->inspection($recordId);
            if ($inspection === null || $inspection->contract_id !== $contractId
                || (! $isSender((string) $inspection->submitted_by_customer_account_id, (string) $contract->awardedCompanyId)
                    && $this->inspectionRead->read($user, $contract->projectId, $contractId, $recordId)['status'] !== 'ready')) {
                return null;
            }

            return ['actorId' => (string) $inspection->submitted_by_customer_account_id, 'companyId' => (string) $contract->awardedCompanyId, 'projectId' => $contract->projectId];
        }

        $report = $this->reports->report($recordId);
        if ($report === null || $report->contract_id !== $contractId
            || (! $isSender((string) $report->author_customer_account_id, (string) $report->author_company_id)
                && $this->reportRead->read($user, $contract->projectId, $contractId, $recordId)['status'] !== 'ready')) {
            return null;
        }

        return ['actorId' => (string) $report->author_customer_account_id, 'companyId' => (string) $report->author_company_id, 'projectId' => $contract->projectId];
    }

    private function noteCount(string $projectId, string $contractId, string $recordType, string $recordId, string $actorId): int
    {
        return $this->noteRows($projectId, $contractId, $recordType, $recordId, $actorId)->count();
    }

    /** @return Collection<int,stdClass> */
    private function noteRows(string $projectId, string $contractId, string $recordType, string $recordId, string $actorId): Collection
    {
        return DB::table('controlled_file_versions')
            ->where('project_id', $projectId)
            ->where('scope_contract_id', $contractId)
            ->where('owning_record_type', self::OWNER_TYPES[$recordType])
            ->where('owning_record_id', $recordId)
            ->where('owning_business_version', 1)
            ->where('uploader_actor_id', $actorId)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            // Notes are often saved within the same second; the web app names them voice-note-1, -2, -3 in recording order.
            ->orderBy('server_recorded_at')
            ->orderBy('filename')
            ->get(['file_version_id', 'media_type', 'server_recorded_at']);
    }

    /** @phpstan-assert-if-true SiteContractSnapshot $contract */
    private function siteIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
