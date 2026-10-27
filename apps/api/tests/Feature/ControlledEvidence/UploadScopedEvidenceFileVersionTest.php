<?php

namespace Tests\Feature\ControlledEvidence;

use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\DTOs\ScopedFileVersionLookup;
use App\Modules\ControlledEvidence\Models\FileVersion;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class UploadScopedEvidenceFileVersionTest extends TestCase
{
    use RefreshDatabase;

    public function test_command_id_from_another_company_cannot_replay_or_reveal_its_file_version(): void
    {
        Storage::fake('local');
        $service = app(UploadScopedEvidenceFileVersion::class);
        $commandId = '19000000-0000-4000-8000-000000000083';
        $first = $service->handle($this->command(
            commandId: $commandId,
            actorId: '10000000-0000-0000-0000-000000000002',
            companyId: '00000000-0000-0000-0000-000000000002',
            recordId: '19000000-0000-4000-8000-000000000201',
        ));

        self::assertSame('created', $first->status);
        self::assertNotEmpty($first->record['file_version_id'] ?? null);
        $this->assertDatabaseHas('controlled_file_versions', [
            'file_version_id' => $first->record['file_version_id'],
            'evidence_kind' => 'companyRegistration',
            'expires_at' => '2030-06-30',
        ]);
        $persisted = FileVersion::query()->where('file_version_id', $first->record['file_version_id'])->firstOrFail();
        self::assertSame('companyRegistration', $persisted->evidence_kind);
        self::assertInstanceOf(CarbonImmutable::class, $persisted->expires_at);
        self::assertSame('2030-06-30', $persisted->expires_at->toDateString());
        self::assertSame('20000000-0000-4000-8000-000000000050', $persisted->scope_tender_id);
        $versions = app(FileVersionRepository::class);
        $correctTender = $versions->findByFileVersionId($first->record['file_version_id'], new ScopedFileVersionLookup(
            projectId: '20000000-0000-0000-0000-000000000001',
            uploaderActorId: '10000000-0000-0000-0000-000000000002',
            uploaderCompanyId: '00000000-0000-0000-0000-000000000002',
            scopeCompanyId: '00000000-0000-0000-0000-000000000002',
            owningRecordType: 'design-drawing-revision',
            owningRecordId: '19000000-0000-4000-8000-000000000201',
            businessVersion: 1,
            scopeTenderId: '20000000-0000-4000-8000-000000000050',
        ));
        self::assertNotNull($correctTender);
        self::assertNull($versions->findByFileVersionId($first->record['file_version_id'], new ScopedFileVersionLookup(
            projectId: '20000000-0000-0000-0000-000000000001',
            uploaderActorId: '10000000-0000-0000-0000-000000000002',
            uploaderCompanyId: '00000000-0000-0000-0000-000000000002',
            scopeCompanyId: '00000000-0000-0000-0000-000000000002',
            owningRecordType: 'design-drawing-revision',
            owningRecordId: '19000000-0000-4000-8000-000000000201',
            businessVersion: 1,
            scopeTenderId: '20000000-0000-4000-8000-000000000099',
        )));
        $foreignReplay = $service->handle($this->command(
            commandId: $commandId,
            actorId: '10000000-0000-0000-0000-000000000099',
            companyId: '00000000-0000-0000-0000-000000000099',
            recordId: '19000000-0000-4000-8000-000000000299',
        ));

        self::assertSame('denied', $foreignReplay->status);
        self::assertNull($foreignReplay->record);
        $this->assertDatabaseCount('controlled_file_versions', 1);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 1);
        self::assertCount(1, Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    private function command(string $commandId, string $actorId, string $companyId, string $recordId): ScopedFileUpload
    {
        return new ScopedFileUpload(
            file: UploadedFile::fake()->createWithContent('private.dwg', 'synthetic bytes'),
            commandId: $commandId,
            uploaderActorId: $actorId,
            uploaderCompanyId: $companyId,
            projectId: '20000000-0000-0000-0000-000000000001',
            owningRecordType: 'design-drawing-revision',
            owningRecordId: $recordId,
            businessVersion: 1,
            stillAuthorized: static fn (bool $isReplay): bool => true,
            scopeCompanyId: $companyId,
            evidenceKind: 'companyRegistration',
            expiresAt: '2030-06-30',
            scopeTenderId: '20000000-0000-4000-8000-000000000050',
        );
    }
}
