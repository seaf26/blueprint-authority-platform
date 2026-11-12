<?php

namespace App\Modules\Projects\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Projects\Repositories\Contracts\ProjectDocumentRepository;
use App\Modules\Projects\Repositories\Contracts\ProjectRepository;
use Illuminate\Http\UploadedFile;

final readonly class ProjectDocumentRegister
{
    private const ALLOWED_ROLES = ['owner-procurement-manager'];

    private const ALLOWED_KINDS = ['boq', 'conditions', 'specifications', 'penaltyRules'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectRepository $projects,
        private ProjectDocumentRepository $documents,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array{status:string,data?:list<array<string,mixed>>} */
    public function list(User $user, string $projectId): array
    {
        [$account, $role] = $this->authorized($user, $projectId);
        if ($account === null || $role === null) {
            return ['status' => 'denied'];
        }

        return ['status' => 'ok', 'data' => $this->documents->listForProject($projectId)];
    }

    /** @param array{command_id:string,document_id:string,kind:string,title:string,expected_version:int,file:UploadedFile} $input
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function upload(User $user, string $projectId, array $input): array
    {
        if (! in_array($input['kind'], self::ALLOWED_KINDS, true)) {
            return ['status' => 'invalid'];
        }
        [$account, $role] = $this->authorized($user, $projectId);
        if ($account === null || $role === null) {
            return ['status' => 'denied'];
        }
        $project = $this->projects->find($projectId);
        if ($project === null || $project->owner_company_id !== $account->company_id) {
            return ['status' => 'inaccessible'];
        }
        $onCreated = function ($metadata) use ($input, $projectId, $account): void {
            if ($this->documents->recordUpload($input['document_id'], $projectId, $account->company_id, $input['kind'], $input['title'], $input['expected_version'], $account->id, $metadata) === null) {
                throw new \RuntimeException('The project document version changed before upload was recorded.');
            }
        };
        $result = $this->uploads->handle(new ScopedFileUpload(
            file: $input['file'], commandId: $input['command_id'], uploaderActorId: $account->id,
            uploaderCompanyId: $account->company_id, projectId: $projectId,
            owningRecordType: 'project-document', owningRecordId: $input['document_id'],
            businessVersion: $input['expected_version'] + 1,
            stillAuthorized: function () use ($user, $projectId, $account): bool {
                [$current, $currentRole] = $this->authorized($user, $projectId);
                $project = $this->projects->find($projectId);

                return $current !== null && $currentRole !== null && $current->id === $account->id
                    && $project !== null && $project->owner_company_id === $current->company_id;
            },
            scopeCompanyId: $account->company_id,
            evidenceKind: $input['kind'],
            onCreated: $onCreated,
            commandContext: ['document_title' => $input['title'], 'expected_version' => $input['expected_version']],
        ));

        if (in_array($result->status, ['created', 'replayed'], true) && $result->record !== null) {
            return ['status' => $result->status, 'data' => [
                'id' => $input['document_id'], 'kind' => $input['kind'], 'title' => $input['title'],
                'version' => $input['expected_version'] + 1,
                'file_version' => [
                    'file_version_id' => $result->record['file_version_id'], 'filename' => $result->record['filename'],
                    'media_type' => $result->record['media_type'], 'server_recorded_at' => $result->record['server_recorded_at'],
                ],
            ]];
        }

        return ['status' => $result->status === 'retry-conflict' ? 'retry-conflict' : 'denied'];
    }

    /** @return array{0:CustomerAccount|null,1:string|null} */
    private function authorized(User $user, string $projectId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return [null, null];
        }
        $project = $this->projects->find($projectId);
        if ($project === null || $project->owner_company_id !== $account->company_id) {
            return [null, null];
        }
        $role = $this->authority->roleForProjectAction(
            $user, 'tender.publish', $projectId, AppointmentRequirement::None, self::ALLOWED_ROLES, 'Tender',
        );

        return [$account, $role];
    }
}
