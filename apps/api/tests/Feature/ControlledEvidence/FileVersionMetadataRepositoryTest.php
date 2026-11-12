<?php

namespace Tests\Feature\ControlledEvidence;

use App\Modules\ControlledEvidence\DTOs\ScopedFileVersionLookup;
use App\Modules\ControlledEvidence\Models\FileVersion;
use App\Modules\ControlledEvidence\Repositories\Eloquent\EloquentFileVersionRepository;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class FileVersionMetadataRepositoryTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_resolves_the_exact_immutable_file_version_reference(): void
    {
        $fileVersionId = '19000000-0000-4000-8000-000000000002';

        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:design-r2',
            'file_version_id' => $fileVersionId,
            'file_id' => '19000000-0000-4000-8000-000000000101',
            'filename' => 'A-101-r2.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => '10000000-0000-0000-0000-000000000002',
            'uploader_company_id' => '00000000-0000-0000-0000-000000000002',
            'server_recorded_at' => '2026-10-23 09:00:00',
            'object_version_id' => 'object.design.r2',
            'checksum_sha256' => str_repeat('2', 64),
            'project_id' => '20000000-0000-0000-0000-000000000001',
            'scope_company_id' => null,
            'scope_contract_id' => '22000000-0000-0000-0000-000000000001',
            'scope_tender_id' => null,
            'owning_record_type' => 'design-drawing-revision',
            'owning_record_id' => '19000000-0000-4000-8000-000000000202',
            'owning_business_version' => 2,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'correction' => json_encode([
                'actorId' => '10000000-0000-0000-0000-000000000002',
                'serverTime' => '2026-10-23T09:00:00.000Z',
                'reason' => 'Superseding revision',
                'linkedRecordRef' => [
                    'recordType' => 'design-drawing-revision',
                    'recordId' => '19000000-0000-4000-8000-000000000202',
                    'businessVersion' => 2,
                ],
            ], JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);

        $resolved = app(EloquentFileVersionRepository::class)->findOriginalDesignRevisionVersion(
            $fileVersionId,
            '20000000-0000-0000-0000-000000000001',
            '00000000-0000-0000-0000-000000000002',
            '19000000-0000-4000-8000-000000000202',
            2,
        );

        self::assertNotNull($resolved);
        self::assertSame('file-version:design-r2', $resolved->metadataId);
        self::assertSame($fileVersionId, $resolved->evidenceRef['fileVersionId']);
        self::assertSame('19000000-0000-4000-8000-000000000101', $resolved->evidenceRef['fileId']);
        self::assertSame('object.design.r2', $resolved->evidenceRef['objectVersionId']);
        self::assertSame(str_repeat('2', 64), $resolved->evidenceRef['checksumSha256']);
        self::assertSame('20000000-0000-0000-0000-000000000001', $resolved->evidenceRef['scope']['projectId']);
        self::assertSame('22000000-0000-0000-0000-000000000001', $resolved->evidenceRef['scope']['contractId']);
        self::assertSame(2, $resolved->evidenceRef['owningBusinessVersion']['businessVersion']);
        self::assertSame('original', $resolved->lifecycle);
        self::assertSame($fileVersionId, $resolved->id);
        self::assertArrayNotHasKey('storageKey', $resolved->toArray());
        self::assertArrayNotHasKey('url', $resolved->toArray());
    }

    public function test_it_returns_null_for_a_version_that_does_not_exist(): void
    {
        self::assertNull(app(EloquentFileVersionRepository::class)
            ->findOriginalDesignRevisionVersion(
                '19000000-0000-4000-8000-000000000099',
                '20000000-0000-0000-0000-000000000001',
                '00000000-0000-0000-0000-000000000002',
                '19000000-0000-4000-8000-000000000202',
                2,
            ));
    }

    public function test_file_version_metadata_cannot_be_updated_after_creation(): void
    {
        DB::table('controlled_file_versions')->insert($this->fileVersionRow('19000000-0000-4000-8000-000000000091'));
        $version = FileVersion::query()->where('file_version_id', '19000000-0000-4000-8000-000000000091')->firstOrFail();

        try {
            $version->forceFill(['filename' => 'changed.dwg'])->save();
            self::fail('Immutable FileVersion metadata must reject updates.');
        } catch (\LogicException $exception) {
            self::assertSame('FileVersion metadata is immutable.', $exception->getMessage());
        }

        self::assertSame('A-101-original.dwg', DB::table('controlled_file_versions')
            ->where('file_version_id', '19000000-0000-4000-8000-000000000091')->value('filename'));
    }

    public function test_database_rejects_query_builder_updates_to_immutable_file_versions(): void
    {
        DB::table('controlled_file_versions')->insert($this->fileVersionRow('19000000-0000-4000-8000-000000000093'));

        try {
            DB::table('controlled_file_versions')
                ->where('file_version_id', '19000000-0000-4000-8000-000000000093')
                ->update(['filename' => 'rewritten.dwg']);
            self::fail('The database must reject direct FileVersion updates.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }

        self::assertSame('A-101-original.dwg', DB::table('controlled_file_versions')
            ->where('file_version_id', '19000000-0000-4000-8000-000000000093')->value('filename'));
    }

    public function test_database_rejects_query_builder_deletes_to_immutable_file_versions(): void
    {
        DB::table('controlled_file_versions')->insert($this->fileVersionRow('19000000-0000-4000-8000-000000000094'));

        try {
            DB::table('controlled_file_versions')
                ->where('file_version_id', '19000000-0000-4000-8000-000000000094')
                ->delete();
            self::fail('The database must reject direct FileVersion deletes.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }

        $this->assertDatabaseHas('controlled_file_versions', [
            'file_version_id' => '19000000-0000-4000-8000-000000000094',
        ]);
    }

    public function test_file_version_metadata_cannot_be_deleted_after_creation(): void
    {
        DB::table('controlled_file_versions')->insert($this->fileVersionRow('19000000-0000-4000-8000-000000000092'));
        $version = FileVersion::query()->where('file_version_id', '19000000-0000-4000-8000-000000000092')->firstOrFail();

        try {
            $version->delete();
            self::fail('Immutable FileVersion metadata must reject deletion.');
        } catch (\LogicException $exception) {
            self::assertSame('FileVersion metadata is immutable.', $exception->getMessage());
        }

        self::assertDatabaseHas('controlled_file_versions', ['file_version_id' => '19000000-0000-4000-8000-000000000092']);
    }

    public function test_design_revision_lookup_returns_only_original_version_in_the_requested_scope(): void
    {
        $repository = app(EloquentFileVersionRepository::class);
        $versionId = '19000000-0000-4000-8000-000000000031';
        $revisionId = '19000000-0000-4000-8000-000000000032';
        $row = [
            'id' => 'file-version:design-r1-scoped',
            'file_version_id' => $versionId,
            'file_id' => '19000000-0000-4000-8000-000000000131',
            'filename' => 'A-101-r1.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => '10000000-0000-0000-0000-000000000002',
            'uploader_company_id' => '00000000-0000-0000-0000-000000000002',
            'server_recorded_at' => '2026-10-23 09:00:00',
            'object_version_id' => 'object.design.r1',
            'checksum_sha256' => str_repeat('1', 64),
            'project_id' => '20000000-0000-0000-0000-000000000001',
            'scope_company_id' => null,
            'scope_contract_id' => null,
            'scope_tender_id' => null,
            'owning_record_type' => 'design-drawing-revision',
            'owning_record_id' => $revisionId,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ];
        DB::table('controlled_file_versions')->insert($row);

        $resolved = $repository->findOriginalDesignRevisionVersion(
            $versionId,
            '20000000-0000-0000-0000-000000000001',
            '00000000-0000-0000-0000-000000000002',
            $revisionId,
            1,
        );

        self::assertNotNull($resolved);
        self::assertSame($versionId, $resolved->id);
        self::assertNull($repository->findOriginalDesignRevisionVersion(
            $versionId,
            '20000000-0000-0000-0000-000000000099',
            '00000000-0000-0000-0000-000000000002',
            $revisionId,
            1,
        ));
        self::assertNull($repository->findOriginalDesignRevisionVersion(
            $versionId,
            '20000000-0000-0000-0000-000000000001',
            '00000000-0000-0000-0000-000000000099',
            $revisionId,
            1,
        ));
        self::assertNull($repository->findOriginalDesignRevisionVersion(
            $versionId,
            '20000000-0000-0000-0000-000000000001',
            '00000000-0000-0000-0000-000000000002',
            '19000000-0000-4000-8000-000000000099',
            1,
        ));

        $wrongScope = array_merge($row, [
            'id' => $row['id'].'-wrong-scope',
            'file_version_id' => '19000000-0000-4000-8000-000000000033',
            'scope_company_id' => '00000000-0000-0000-0000-000000000099',
        ]);
        DB::table('controlled_file_versions')->insert($wrongScope);
        self::assertNull($repository->findOriginalDesignRevisionVersion(
            $wrongScope['file_version_id'],
            '20000000-0000-0000-0000-000000000001',
            '00000000-0000-0000-0000-000000000002',
            $revisionId,
            1,
        ));

        $replacement = array_merge($row, [
            'id' => $row['id'].'-replacement',
            'file_version_id' => '19000000-0000-4000-8000-000000000034',
            'lifecycle' => 'replacement',
        ]);
        DB::table('controlled_file_versions')->insert($replacement);
        self::assertNull($repository->findOriginalDesignRevisionVersion(
            $replacement['file_version_id'],
            '20000000-0000-0000-0000-000000000001',
            '00000000-0000-0000-0000-000000000002',
            $revisionId,
            1,
        ));
    }

    public function test_payment_evidence_lookup_requires_exact_contract_line_and_business_version_owner_scope(): void
    {
        $versionId = '19000000-0000-4000-8000-000000000171';
        $projectId = '20000000-0000-0000-0000-000000000001';
        $contractId = '29000000-0000-0000-0000-000000000001';
        $lineId = '39000000-0000-0000-0000-000000000001';
        DB::table('controlled_file_versions')->insert(array_merge($this->fileVersionRow($versionId), [
            'project_id' => $projectId,
            'scope_company_id' => '00000000-0000-0000-0000-000000000002',
            'scope_contract_id' => $contractId,
            'owning_record_type' => 'ipc-claim-line',
            'owning_record_id' => $lineId,
            'owning_business_version' => 3,
            'evidence_kind' => 'ipc-qs-decision',
        ]));
        $repository = app(EloquentFileVersionRepository::class);

        self::assertSame($versionId, $repository->findOriginalVersionForOwnerScope(
            $versionId, $projectId, $contractId, 'ipc-claim-line', $lineId, 3,
        )?->id);
        foreach ([
            [$versionId, $projectId, '29000000-0000-0000-0000-000000000099', 'ipc-claim-line', $lineId, 3],
            [$versionId, $projectId, $contractId, 'ipc-claim-line', '39000000-0000-0000-0000-000000000099', 3],
            [$versionId, $projectId, $contractId, 'ipc-claim-line', $lineId, 2],
            ['19000000-0000-4000-8000-000000000199', $projectId, $contractId, 'ipc-claim-line', $lineId, 3],
        ] as [$fileId, $project, $contract, $ownerType, $ownerId, $version]) {
            self::assertNull($repository->findOriginalVersionForOwnerScope($fileId, $project, $contract, $ownerType, $ownerId, $version));
        }
    }

    public function test_upload_retry_receipt_and_file_version_are_returned_only_to_the_exact_uploader_scope(): void
    {
        $repository = app(EloquentFileVersionRepository::class);
        $fileVersionId = '19000000-0000-4000-8000-000000000081';
        $commandId = '19000000-0000-4000-8000-000000000082';
        $actorId = '10000000-0000-0000-0000-000000000002';
        $companyId = '00000000-0000-0000-0000-000000000002';
        $projectId = '20000000-0000-0000-0000-000000000001';

        DB::table('controlled_file_versions')->insert(array_merge($this->fileVersionRow($fileVersionId), [
            'uploader_actor_id' => $actorId,
            'uploader_company_id' => $companyId,
            'project_id' => $projectId,
            'scope_company_id' => $companyId,
        ]));
        DB::table('controlled_file_upload_receipts')->insert([
            'command_id' => $commandId,
            'command_fingerprint' => hash('sha256', 'exact scoped upload'),
            'file_version_id' => $fileVersionId,
            'created_at' => now(),
        ]);

        self::assertTrue($repository->uploadCommandIdExists($commandId));
        $recordId = '19000000-0000-4000-8000-000000000201';
        $scopeValues = [
            'projectId' => $projectId,
            'uploaderActorId' => $actorId,
            'uploaderCompanyId' => $companyId,
            'scopeCompanyId' => $companyId,
            'owningRecordType' => 'design-drawing-revision',
            'owningRecordId' => $recordId,
            'businessVersion' => 1,
        ];
        $scope = static fn (array $changes = []): ScopedFileVersionLookup => new ScopedFileVersionLookup(...array_merge($scopeValues, $changes));
        self::assertSame(
            ['command_fingerprint' => hash('sha256', 'exact scoped upload'), 'file_version_id' => $fileVersionId],
            $repository->findUploadReceipt($commandId, $scope()),
        );
        foreach ([
            ['uploaderActorId' => '10000000-0000-0000-0000-000000000099'],
            ['projectId' => '20000000-0000-0000-0000-000000000099'],
            ['uploaderCompanyId' => '00000000-0000-0000-0000-000000000099'],
            ['owningRecordId' => '19000000-0000-4000-8000-000000000099'],
        ] as $wrongScope) {
            self::assertNull($repository->findUploadReceipt($commandId, $scope($wrongScope)));
        }
        self::assertNotNull($repository->findByFileVersionId($fileVersionId, $scope()));
        foreach ([
            ['uploaderActorId' => '10000000-0000-0000-0000-000000000099'],
            ['projectId' => '20000000-0000-0000-0000-000000000099'],
            ['uploaderCompanyId' => '00000000-0000-0000-0000-000000000099'],
            ['scopeCompanyId' => '00000000-0000-0000-0000-000000000099'],
            ['owningRecordId' => '19000000-0000-4000-8000-000000000099'],
        ] as $wrongScope) {
            self::assertNull($repository->findByFileVersionId($fileVersionId, $scope($wrongScope)));
        }
    }

    /** @return array<string, mixed> */
    private function fileVersionRow(string $fileVersionId): array
    {
        return [
            'id' => 'file-version:immutable-test-'.$fileVersionId,
            'file_version_id' => $fileVersionId,
            'file_id' => '19000000-0000-4000-8000-000000000101',
            'filename' => 'A-101-original.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => '10000000-0000-0000-0000-000000000002',
            'uploader_company_id' => '00000000-0000-0000-0000-000000000002',
            'server_recorded_at' => '2026-10-23 09:00:00',
            'object_version_id' => 'object.design.original',
            'checksum_sha256' => str_repeat('a', 64),
            'project_id' => '20000000-0000-0000-0000-000000000001',
            'scope_company_id' => null,
            'scope_contract_id' => null,
            'scope_tender_id' => null,
            'owning_record_type' => 'design-drawing-revision',
            'owning_record_id' => '19000000-0000-4000-8000-000000000201',
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ];
    }
}
