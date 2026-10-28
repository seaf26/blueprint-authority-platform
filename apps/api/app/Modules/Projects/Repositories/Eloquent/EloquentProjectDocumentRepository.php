<?php

namespace App\Modules\Projects\Repositories\Eloquent;

use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\Projects\Repositories\Contracts\ProjectDocumentRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class EloquentProjectDocumentRepository implements ProjectDocumentRepository
{
    public function listForProject(string $projectId): array
    {
        return DB::table('project_documents as d')
            ->join('project_document_versions as v', 'v.project_document_id', '=', 'd.id')
            ->join('controlled_file_versions as f', 'f.file_version_id', '=', 'v.file_version_id')
            ->where('d.project_id', $projectId)
            ->orderBy('d.document_kind')->orderBy('d.title')->orderBy('v.business_version')
            ->get(['d.id', 'd.document_kind', 'd.title', 'd.current_version', 'v.business_version', 'v.file_version_id', 'f.filename', 'f.media_type', 'v.recorded_at'])
            ->map(static fn (object $row): array => [
                'id' => $row->id, 'kind' => $row->document_kind, 'title' => $row->title,
                'version' => (int) $row->business_version, 'is_current' => (int) $row->business_version === (int) $row->current_version,
                'file_version_id' => $row->file_version_id,
                'file_version' => ['file_version_id' => $row->file_version_id, 'filename' => $row->filename, 'media_type' => $row->media_type, 'recorded_at' => $row->recorded_at],
            ])->all();
    }

    public function findForUpdate(string $documentId, string $projectId): ?array
    {
        $row = DB::table('project_documents')->where('id', $documentId)->where('project_id', $projectId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    /** @return array{id:string,version:int}|null */
    public function recordUpload(string $documentId, string $projectId, string $companyId, string $kind, string $title, int $expectedVersion, string $accountId, FileVersionMetadata $file): ?array
    {
        $document = $this->findForUpdate($documentId, $projectId);
        if ($document === null) {
            if ($expectedVersion !== 0) {
                return null;
            }
            $now = now();
            DB::table('project_documents')->insert([
                'id' => $documentId, 'project_id' => $projectId, 'owner_company_id' => $companyId,
                'document_kind' => $kind, 'title' => $title, 'current_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $version = 1;
        } else {
            if ($document['owner_company_id'] !== $companyId || $document['document_kind'] !== $kind || $document['title'] !== $title
                || (int) $document['current_version'] !== $expectedVersion || $expectedVersion < 1) {
                return null;
            }
            $version = $expectedVersion + 1;
            DB::table('project_documents')->where('id', $documentId)->update(['current_version' => $version, 'updated_at' => now()]);
        }
        $now = now();
        DB::table('project_document_versions')->insert([
            'id' => (string) Str::uuid(), 'project_document_id' => $documentId, 'business_version' => $version,
            'file_version_id' => $file->id, 'uploaded_by_customer_account_id' => $accountId,
            'recorded_at' => $file->serverRecordedAt, 'created_at' => $now, 'updated_at' => $now,
        ]);

        return ['id' => $documentId, 'version' => $version];
    }

    /** @return array<string,array{file_version_id:string,kind:string,owning_record_type:string,owning_record_id:string,owning_business_version:int}> */
    public function currentTenderSourcesForUpdate(string $projectId, array $fileVersionIds): array
    {
        if ($fileVersionIds === []) {
            return [];
        }

        return DB::table('project_documents as d')
            ->join('project_document_versions as v', 'v.project_document_id', '=', 'd.id')
            ->join('controlled_file_versions as f', 'f.file_version_id', '=', 'v.file_version_id')
            ->where('d.project_id', $projectId)->whereIn('v.file_version_id', $fileVersionIds)
            ->whereColumn('v.business_version', 'd.current_version')
            ->whereIn('d.document_kind', ['boq', 'conditions', 'specifications'])
            ->lockForUpdate()->get(['v.file_version_id', 'd.document_kind', 'd.id', 'v.business_version'])
            ->mapWithKeys(static fn (object $row): array => [$row->file_version_id => [
                'file_version_id' => $row->file_version_id, 'kind' => $row->document_kind,
                'owning_record_type' => 'project-document', 'owning_record_id' => $row->id, 'owning_business_version' => $row->business_version,
            ]])->all();
    }
}
