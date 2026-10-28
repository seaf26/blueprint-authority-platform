<?php

namespace Tests\Feature\ControlledEvidence;

use App\Modules\ControlledEvidence\DTOs\ScopedFileReplacement;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\ReplaceScopedEvidenceFileVersion;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Mockery;
use RuntimeException;
use Tests\TestCase;

final class ReplaceScopedEvidenceFileVersionTest extends TestCase
{
    use RefreshDatabase;

    public function test_replacement_appends_a_distinct_exact_version_and_preserves_the_original_pin(): void
    {
        Storage::fake('local');
        $originalId = '19000000-0000-4000-8000-000000000001';
        $this->insertOriginal($originalId);

        $result = app(ReplaceScopedEvidenceFileVersion::class)->handle(new ScopedFileReplacement(
            file: UploadedFile::fake()->createWithContent('A-101-corrected.dwg', 'corrected private bytes'),
            originalFileVersionId: $originalId,
            uploaderActorId: '10000000-0000-0000-0000-000000000002',
            uploaderCompanyId: '00000000-0000-0000-0000-000000000002',
            projectId: '20000000-0000-0000-0000-000000000001',
            contractId: '22000000-0000-0000-0000-000000000001',
            owningRecordType: 'design-drawing-revision',
            owningRecordId: '19000000-0000-4000-8000-000000000201',
            businessVersion: 1,
            correctionReason: 'Corrected source drawing',
            stillAuthorized: static fn (): bool => true,
            expiresAt: '2030-06-30',
            replaceExpiry: true,
        ));

        self::assertNotNull($result);
        self::assertNotSame($originalId, $result->id);
        self::assertSame('replacement', $result->lifecycle);
        self::assertSame($originalId, $result->replacesFileVersionId);
        self::assertSame('Corrected source drawing', $result->correction['reason']);
        self::assertSame(hash('sha256', 'corrected private bytes'), $result->evidenceRef['checksumSha256']);
        self::assertSame('19000000-0000-4000-8000-000000000101', $result->evidenceRef['fileId']);
        self::assertSame('companyRegistration', $result->evidenceKind);
        self::assertSame('2030-06-30', $result->expiresAt);
        self::assertDatabaseHas('controlled_file_versions', [
            'file_version_id' => $result->id,
            'evidence_kind' => 'companyRegistration',
            'expires_at' => '2030-06-30',
        ]);
        self::assertSame($originalId, DB::table('controlled_file_versions')->where('file_version_id', $originalId)->value('file_version_id'));
        self::assertSame('original', DB::table('controlled_file_versions')->where('file_version_id', $originalId)->value('lifecycle'));
        self::assertSame(2, DB::table('controlled_file_versions')->count());
        self::assertCount(1, Storage::disk('local')->allFiles('controlled-evidence/originals'));
        self::assertSame(
            'private',
            Storage::disk('local')->getVisibility('controlled-evidence/originals/'.$result->evidenceRef['objectVersionId']),
        );
    }

    public function test_database_failure_after_staging_rolls_back_metadata_and_discards_the_object(): void
    {
        Storage::fake('local');
        $originalId = '19000000-0000-4000-8000-000000000011';
        $this->insertOriginal($originalId);
        $realRepository = app(FileVersionRepository::class);
        $original = $realRepository->findOriginalVersionForOwner(
            $originalId,
            '20000000-0000-0000-0000-000000000001',
            '00000000-0000-0000-0000-000000000002',
            'design-drawing-revision',
            '19000000-0000-4000-8000-000000000201',
            1,
            '22000000-0000-0000-0000-000000000001',
        );
        self::assertNotNull($original);

        $repository = Mockery::mock(FileVersionRepository::class);
        $repository->shouldReceive('findOriginalVersionForOwner')->twice()->andReturn($original);
        $repository->shouldReceive('appendReplacement')->once()->andReturnUsing(
            static function ($metadata) use ($realRepository): void {
                $realRepository->appendReplacement($metadata);
                throw new RuntimeException('Simulated failure after metadata insert.');
            },
        );
        $this->app->instance(FileVersionRepository::class, $repository);

        try {
            app(ReplaceScopedEvidenceFileVersion::class)->handle(new ScopedFileReplacement(
                file: UploadedFile::fake()->createWithContent('A-101-corrected.dwg', 'corrected private bytes'),
                originalFileVersionId: $originalId,
                uploaderActorId: '10000000-0000-0000-0000-000000000002',
                uploaderCompanyId: '00000000-0000-0000-0000-000000000002',
                projectId: '20000000-0000-0000-0000-000000000001',
                contractId: '22000000-0000-0000-0000-000000000001',
                owningRecordType: 'design-drawing-revision',
                owningRecordId: '19000000-0000-4000-8000-000000000201',
                businessVersion: 1,
                correctionReason: 'Corrected source drawing',
                stillAuthorized: static fn (): bool => true,
            ));
            self::fail('The simulated metadata persistence failure should propagate.');
        } catch (RuntimeException $exception) {
            self::assertSame('Simulated failure after metadata insert.', $exception->getMessage());
        }

        self::assertSame(1, DB::table('controlled_file_versions')->count());
        self::assertSame($originalId, DB::table('controlled_file_versions')->value('file_version_id'));
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_replacement_denies_a_guessed_original_without_disclosing_or_storing_bytes(): void
    {
        Storage::fake('local');

        self::assertNull(app(ReplaceScopedEvidenceFileVersion::class)->handle(new ScopedFileReplacement(
            file: UploadedFile::fake()->createWithContent('A-101-corrected.dwg', 'corrected private bytes'),
            originalFileVersionId: '19000000-0000-4000-8000-000000000099',
            uploaderActorId: '10000000-0000-0000-0000-000000000002',
            uploaderCompanyId: '00000000-0000-0000-0000-000000000002',
            projectId: '20000000-0000-0000-0000-000000000001',
            contractId: '22000000-0000-0000-0000-000000000001',
            owningRecordType: 'design-drawing-revision',
            owningRecordId: '19000000-0000-4000-8000-000000000201',
            businessVersion: 1,
            correctionReason: 'Corrected source drawing',
            stillAuthorized: static fn (): bool => true,
        )));

        $this->assertDatabaseCount('controlled_file_versions', 0);
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_replacement_denies_an_original_from_another_contract_without_storing_bytes(): void
    {
        Storage::fake('local');
        $originalId = '19000000-0000-4000-8000-000000000003';
        $this->insertOriginal($originalId, '22000000-0000-0000-0000-000000000002');

        self::assertNull(app(ReplaceScopedEvidenceFileVersion::class)->handle(new ScopedFileReplacement(
            file: UploadedFile::fake()->createWithContent('A-101-corrected.dwg', 'corrected private bytes'),
            originalFileVersionId: $originalId,
            uploaderActorId: '10000000-0000-0000-0000-000000000002',
            uploaderCompanyId: '00000000-0000-0000-0000-000000000002',
            projectId: '20000000-0000-0000-0000-000000000001',
            contractId: '22000000-0000-0000-0000-000000000001',
            owningRecordType: 'design-drawing-revision',
            owningRecordId: '19000000-0000-4000-8000-000000000201',
            businessVersion: 1,
            correctionReason: 'Corrected source drawing',
            stillAuthorized: static fn (): bool => true,
        )));

        $this->assertDatabaseCount('controlled_file_versions', 1);
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    private function insertOriginal(string $fileVersionId, ?string $contractId = null): void
    {
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:'.$fileVersionId,
            'file_version_id' => $fileVersionId,
            'file_id' => '19000000-0000-4000-8000-000000000101',
            'filename' => 'A-101-original.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => '10000000-0000-0000-0000-000000000002',
            'uploader_company_id' => '00000000-0000-0000-0000-000000000002',
            'server_recorded_at' => now(),
            'object_version_id' => 'object.original',
            'checksum_sha256' => str_repeat('a', 64),
            'project_id' => '20000000-0000-0000-0000-000000000001',
            'scope_company_id' => null,
            'scope_contract_id' => $contractId,
            'scope_tender_id' => null,
            'owning_record_type' => 'design-drawing-revision',
            'owning_record_id' => '19000000-0000-4000-8000-000000000201',
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'evidence_kind' => 'companyRegistration',
            'expires_at' => '2026-01-01',
            'created_at' => now(),
        ]);
    }
}
