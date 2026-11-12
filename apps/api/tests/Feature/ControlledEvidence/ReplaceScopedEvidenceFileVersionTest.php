<?php

namespace Tests\Feature\ControlledEvidence;

use App\Modules\ControlledEvidence\DTOs\ScopedFileReplacement;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\ReplaceScopedEvidenceFileVersion;
use App\Modules\ControlledEvidence\Services\StoredEvidenceObjectVersion;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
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
            commandId: '40000000-0000-4000-8000-000000000001',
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

        self::assertSame('created', $result->status);
        $metadata = $result->metadata;
        self::assertNotNull($metadata);
        self::assertNotSame($originalId, $metadata->id);
        self::assertSame('replacement', $metadata->lifecycle);
        self::assertSame($originalId, $metadata->replacesFileVersionId);
        self::assertSame('Corrected source drawing', $metadata->correction['reason']);
        self::assertSame(hash('sha256', 'corrected private bytes'), $metadata->evidenceRef['checksumSha256']);
        self::assertSame('19000000-0000-4000-8000-000000000101', $metadata->evidenceRef['fileId']);
        self::assertSame('companyRegistration', $metadata->evidenceKind);
        self::assertSame('2030-06-30', $metadata->expiresAt);
        self::assertDatabaseHas('controlled_file_versions', [
            'file_version_id' => $metadata->id,
            'evidence_kind' => 'companyRegistration',
            'expires_at' => '2030-06-30',
        ]);
        self::assertSame($originalId, DB::table('controlled_file_versions')->where('file_version_id', $originalId)->value('file_version_id'));
        self::assertSame('original', DB::table('controlled_file_versions')->where('file_version_id', $originalId)->value('lifecycle'));
        self::assertSame(2, DB::table('controlled_file_versions')->count());
        self::assertCount(1, Storage::disk('local')->allFiles('controlled-evidence/originals'));
        self::assertSame(
            'private',
            Storage::disk('local')->getVisibility('controlled-evidence/originals/'.$metadata->evidenceRef['objectVersionId']),
        );
        $this->assertDatabaseHas('controlled_file_replacement_receipts', [
            'command_id' => '40000000-0000-4000-8000-000000000001',
            'file_version_id' => $metadata->id,
        ]);
    }

    public function test_identical_replacement_retry_reuses_the_original_result_without_storing_duplicate_bytes(): void
    {
        Storage::fake('local');
        $originalId = '19000000-0000-4000-8000-000000000011';
        $this->insertOriginal($originalId);
        $service = app(ReplaceScopedEvidenceFileVersion::class);
        $commandId = '40000000-0000-4000-8000-000000000011';

        $first = $service->handle($this->replacement($commandId, $originalId));
        $retry = $service->handle($this->replacement($commandId, $originalId));

        self::assertSame('created', $first->status);
        self::assertSame('replayed', $retry->status);
        self::assertSame($first->metadata?->id, $retry->metadata?->id);
        self::assertDatabaseCount('controlled_file_versions', 2);
        self::assertDatabaseCount('controlled_file_replacement_receipts', 1);
        self::assertCount(1, Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_replacement_receipt_cannot_be_updated_or_deleted(): void
    {
        Storage::fake('local');
        $originalId = '19000000-0000-4000-8000-000000000015';
        $this->insertOriginal($originalId);
        $service = app(ReplaceScopedEvidenceFileVersion::class);
        $commandId = '40000000-0000-4000-8000-000000000015';
        $result = $service->handle($this->replacement($commandId, $originalId));
        self::assertSame('created', $result->status);

        try {
            DB::table('controlled_file_replacement_receipts')
                ->where('command_id', $commandId)
                ->update(['command_fingerprint' => str_repeat('0', 64)]);
            self::fail('The database must reject receipt updates.');
        } catch (QueryException) {
            self::assertDatabaseHas('controlled_file_replacement_receipts', [
                'command_id' => $commandId,
                'file_version_id' => $result->metadata?->id,
            ]);
        }

        try {
            DB::table('controlled_file_replacement_receipts')->where('command_id', $commandId)->delete();
            self::fail('The database must reject receipt deletes.');
        } catch (QueryException) {
            $this->assertDatabaseHas('controlled_file_replacement_receipts', [
                'command_id' => $commandId,
                'file_version_id' => $result->metadata?->id,
            ]);
        }
    }

    public function test_reused_replacement_command_id_with_changed_facts_conflicts_without_storing_bytes(): void
    {
        Storage::fake('local');
        $originalId = '19000000-0000-4000-8000-000000000012';
        $this->insertOriginal($originalId);
        $service = app(ReplaceScopedEvidenceFileVersion::class);
        $commandId = '40000000-0000-4000-8000-000000000012';

        $first = $service->handle($this->replacement($commandId, $originalId));
        $conflictingRetry = $service->handle($this->replacement(
            $commandId,
            $originalId,
            correctionReason: 'Changed reason for the same command key',
        ));

        self::assertSame('created', $first->status);
        self::assertSame('retry-conflict', $conflictingRetry->status);
        self::assertNull($conflictingRetry->metadata);
        self::assertDatabaseCount('controlled_file_versions', 2);
        self::assertDatabaseCount('controlled_file_replacement_receipts', 1);
        self::assertCount(1, Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_replacement_retry_requires_current_authority_before_revealing_the_stored_result(): void
    {
        Storage::fake('local');
        $originalId = '19000000-0000-4000-8000-000000000013';
        $this->insertOriginal($originalId);
        $authorized = true;
        $command = $this->replacement(
            '40000000-0000-4000-8000-000000000013',
            $originalId,
            stillAuthorized: function () use (&$authorized): bool {
                return $authorized;
            },
        );
        $service = app(ReplaceScopedEvidenceFileVersion::class);

        $first = $service->handle($command);
        $authorized = false;
        $retry = $service->handle($command);

        self::assertSame('created', $first->status);
        self::assertSame('denied', $retry->status);
        self::assertNull($retry->metadata);
        self::assertDatabaseCount('controlled_file_versions', 2);
        self::assertCount(1, Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_concurrent_identical_replacement_requests_commit_one_file_version_and_receipt(): void
    {
        $originalId = '19000000-0000-4000-8000-000000000014';
        $this->insertOriginal($originalId);
        // The forked workers need to observe the exact original record created above.
        // Mark the shared schema stale so the next test starts from a fresh migration.
        if (DB::connection()->transactionLevel() > 0) {
            DB::connection()->commit();
            RefreshDatabaseState::$migrated = false;
        }
        $storagePath = sys_get_temp_dir().'/controlled-replacement-race-'.bin2hex(random_bytes(8));
        mkdir($storagePath, 0700, true);
        $workers = [];

        try {
            for ($index = 0; $index < 2; $index++) {
                $pair = stream_socket_pair(STREAM_PF_UNIX, STREAM_SOCK_STREAM, STREAM_IPPROTO_IP);
                self::assertNotFalse($pair);
                $pid = pcntl_fork();
                self::assertNotSame(-1, $pid, 'pcntl_fork must start independent replacement workers.');
                if ($pid === 0) {
                    fclose($pair[0]);
                    DB::disconnect();
                    DB::purge();
                    DB::reconnect();
                    $store = new class($pair[1], $storagePath) implements PrivateEvidenceObjectStore
                    {
                        public function __construct(private mixed $socket, private readonly string $path) {}

                        public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
                        {
                            $source = $file->getRealPath();
                            $contents = $source === false ? false : file_get_contents($source);
                            if (! is_string($contents)) {
                                throw new RuntimeException('The test replacement source could not be read.');
                            }
                            file_put_contents($this->path.'/'.$objectVersionId, $contents, LOCK_EX);
                            fwrite($this->socket, "stored\n");
                            if (fgets($this->socket) !== "go\n") {
                                throw new RuntimeException('The test replacement barrier was not released.');
                            }

                            return new StoredEvidenceObjectVersion($objectVersionId, hash('sha256', $contents));
                        }

                        public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
                        {
                            return false;
                        }

                        public function discardUncommitted(string $objectVersionId): void
                        {
                            $path = $this->path.'/'.$objectVersionId;
                            if (is_file($path)) {
                                unlink($path);
                            }
                        }
                    };
                    app()->instance(PrivateEvidenceObjectStore::class, $store);

                    try {
                        $result = app(ReplaceScopedEvidenceFileVersion::class)->handle($this->replacement(
                            '40000000-0000-4000-8000-000000000014',
                            $originalId,
                        ));
                        fwrite($pair[1], json_encode(['status' => $result->status, 'file_version_id' => $result->metadata?->id], JSON_THROW_ON_ERROR)."\n");
                        fclose($pair[1]);
                        exit(0);
                    } catch (\Throwable $exception) {
                        fwrite($pair[1], json_encode(['status' => 'worker-error', 'message' => $exception->getMessage()], JSON_THROW_ON_ERROR)."\n");
                        fclose($pair[1]);
                        exit(1);
                    }
                }

                fclose($pair[1]);
                $workers[] = ['pid' => $pid, 'socket' => $pair[0]];
            }

            foreach ($workers as $worker) {
                self::assertSame("stored\n", fgets($worker['socket']), 'Both requests must stage bytes before either commits.');
            }
            foreach ($workers as $worker) {
                fwrite($worker['socket'], "go\n");
            }

            $results = [];
            foreach ($workers as $worker) {
                $line = fgets($worker['socket']);
                fclose($worker['socket']);
                pcntl_waitpid($worker['pid'], $exitStatus);
                self::assertSame(0, pcntl_wexitstatus($exitStatus), 'A parallel replacement worker failed: '.$line);
                $results[] = json_decode((string) $line, true, 512, JSON_THROW_ON_ERROR);
            }

            $statuses = array_column($results, 'status');
            sort($statuses);
            self::assertSame(['created', 'replayed'], $statuses);
            self::assertSame($results[0]['file_version_id'], $results[1]['file_version_id']);
            self::assertDatabaseCount('controlled_file_versions', 2);
            self::assertDatabaseCount('controlled_file_replacement_receipts', 1);
            self::assertCount(1, array_diff(scandir($storagePath) ?: [], ['.', '..']), 'The losing retry must discard its staged object.');
        } finally {
            foreach ($workers as $worker) {
                if (is_resource($worker['socket'])) {
                    fclose($worker['socket']);
                }
                $waitedPid = pcntl_waitpid($worker['pid'], $exitStatus, WNOHANG);
                if ($waitedPid === 0) {
                    posix_kill($worker['pid'], SIGTERM);
                    pcntl_waitpid($worker['pid'], $exitStatus);
                }
            }
            File::deleteDirectory($storagePath);
        }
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
        $repository->shouldReceive('findReplacementReceipt')->twice()->andReturn(null);
        $repository->shouldReceive('replacementCommandIdExists')->twice()->andReturnFalse();
        $repository->shouldReceive('appendReplacement')->once()->andReturnUsing(
            static function ($metadata, $commandId, $fingerprint) use ($realRepository): void {
                $realRepository->appendReplacement($metadata, $commandId, $fingerprint);
                throw new RuntimeException('Simulated failure after metadata insert.');
            },
        );
        $this->app->instance(FileVersionRepository::class, $repository);

        try {
            app(ReplaceScopedEvidenceFileVersion::class)->handle(new ScopedFileReplacement(
                file: UploadedFile::fake()->createWithContent('A-101-corrected.dwg', 'corrected private bytes'),
                commandId: '40000000-0000-4000-8000-000000000021',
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

        self::assertSame('denied', app(ReplaceScopedEvidenceFileVersion::class)->handle(new ScopedFileReplacement(
            file: UploadedFile::fake()->createWithContent('A-101-corrected.dwg', 'corrected private bytes'),
            commandId: '40000000-0000-4000-8000-000000000099',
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
        ))->status);

        $this->assertDatabaseCount('controlled_file_versions', 0);
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_replacement_denies_an_original_from_another_contract_without_storing_bytes(): void
    {
        Storage::fake('local');
        $originalId = '19000000-0000-4000-8000-000000000003';
        $this->insertOriginal($originalId, '22000000-0000-0000-0000-000000000002');

        self::assertSame('denied', app(ReplaceScopedEvidenceFileVersion::class)->handle(new ScopedFileReplacement(
            file: UploadedFile::fake()->createWithContent('A-101-corrected.dwg', 'corrected private bytes'),
            commandId: '40000000-0000-4000-8000-000000000098',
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
        ))->status);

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

    private function replacement(
        string $commandId,
        string $originalFileVersionId,
        string $correctionReason = 'Corrected source drawing',
        ?\Closure $stillAuthorized = null,
    ): ScopedFileReplacement {
        return new ScopedFileReplacement(
            file: UploadedFile::fake()->createWithContent('A-101-corrected.dwg', 'corrected private bytes'),
            commandId: $commandId,
            originalFileVersionId: $originalFileVersionId,
            uploaderActorId: '10000000-0000-0000-0000-000000000002',
            uploaderCompanyId: '00000000-0000-0000-0000-000000000002',
            projectId: '20000000-0000-0000-0000-000000000001',
            contractId: '22000000-0000-0000-0000-000000000001',
            owningRecordType: 'design-drawing-revision',
            owningRecordId: '19000000-0000-4000-8000-000000000201',
            businessVersion: 1,
            correctionReason: $correctionReason,
            stillAuthorized: $stillAuthorized ?? static fn (): bool => true,
        );
    }
}
