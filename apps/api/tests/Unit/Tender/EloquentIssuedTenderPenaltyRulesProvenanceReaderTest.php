<?php

namespace Tests\Unit\Tender;

use App\Modules\Tender\Repositories\Eloquent\EloquentIssuedTenderDocumentsRepository;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class EloquentIssuedTenderPenaltyRulesProvenanceReaderTest extends TestCase
{
    private const CONNECTION = 'tender_penalty_rules_provenance_test';

    private string $previousConnection;

    protected function setUp(): void
    {
        parent::setUp();

        $this->previousConnection = DB::getDefaultConnection();
        config()->set('database.connections.'.self::CONNECTION, ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']);
        DB::purge(self::CONNECTION);
        DB::setDefaultConnection(self::CONNECTION);
        Schema::create('tender_packages', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->string('project_id');
            $table->string('state');
            $table->unsignedInteger('business_version');
            $table->timestamp('issued_at')->nullable();
        });
        Schema::create('tender_package_file_versions', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->string('tender_package_id');
            $table->string('file_version_id');
            $table->string('kind');
            $table->text('source_ref');
        });
        Schema::create('controlled_file_versions', function (Blueprint $table): void {
            $table->string('file_version_id')->primary();
            $table->string('file_id');
            $table->string('object_version_id');
            $table->string('checksum_sha256');
            $table->string('project_id');
            $table->string('owning_record_type');
            $table->string('owning_record_id');
            $table->unsignedInteger('owning_business_version');
            $table->string('lifecycle');
            $table->string('replaces_file_version_id')->nullable();
        });
    }

    protected function tearDown(): void
    {
        DB::disconnect(self::CONNECTION);
        DB::purge(self::CONNECTION);
        DB::setDefaultConnection($this->previousConnection);

        parent::tearDown();
    }

    public function test_it_reads_the_exact_issued_penalty_file_from_the_phase_integration_fixture(): void
    {
        $fixture = $this->fixture();
        $this->seedExactFixturePin($fixture);

        $result = (new EloquentIssuedTenderDocumentsRepository)->findIssuedPenaltyRules($fixture['tender']['packageRef']['recordId']);

        self::assertNotNull($result);
        self::assertTrue($result->isExactIssuedPackageEvidence());
        self::assertSame($fixture['projectId'], $result->projectId);
        self::assertSame($fixture['tender']['packageRef']['businessVersion'], $result->packageBusinessVersion);
        self::assertSame($fixture['tender']['issuedPenaltyEvidence']['fileVersionId'], $result->fileVersionId);
        self::assertSame($fixture['tender']['issuedPenaltyEvidence']['checksumSha256'], $result->checksumSha256);
        self::assertSame($fixture['tender']['issuedPenaltyEvidence']['owningBusinessVersion']['recordId'], $result->owningRecordId);
    }

    public function test_it_fails_closed_for_missing_duplicate_or_mismatched_penalty_pin_evidence(): void
    {
        $fixture = $this->fixture();
        $reader = new EloquentIssuedTenderDocumentsRepository;
        self::assertNull($reader->findIssuedPenaltyRules($fixture['tender']['packageRef']['recordId']));

        $this->seedExactFixturePin($fixture);
        $this->seedExactFixturePin($fixture, 'duplicate-file-version');
        self::assertNull($reader->findIssuedPenaltyRules($fixture['tender']['packageRef']['recordId']));

        DB::table('tender_package_file_versions')->delete();
        DB::table('controlled_file_versions')->delete();
        $this->seedExactFixturePin($fixture, null, ['recordId' => 'foreign-owner']);
        self::assertNull($reader->findIssuedPenaltyRules($fixture['tender']['packageRef']['recordId']));

        DB::table('tender_package_file_versions')->delete();
        DB::table('controlled_file_versions')->delete();
        $this->seedExactFixturePin($fixture, null, [], 'foreign-project');
        self::assertNull($reader->findIssuedPenaltyRules($fixture['tender']['packageRef']['recordId']));
    }

    /** @return array<string,mixed> */
    private function fixture(): array
    {
        $path = dirname(__DIR__, 5).'/contracts/fixtures/phase-integration.fixture.json';

        return json_decode((string) file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
    }

    /** @param array<string,mixed> $fixture
     * @param  array<string,mixed>  $sourceOverride
     */
    private function seedExactFixturePin(array $fixture, ?string $fileVersionId = null, array $sourceOverride = [], ?string $fileProjectId = null): void
    {
        $package = $fixture['tender']['packageRef'];
        $evidence = $fixture['tender']['issuedPenaltyEvidence'];
        DB::table('tender_packages')->updateOrInsert(['id' => $package['recordId']], [
            'project_id' => $fixture['projectId'], 'state' => 'published', 'business_version' => $package['businessVersion'], 'issued_at' => now(),
        ]);
        $fileVersionId ??= $evidence['fileVersionId'];
        DB::table('controlled_file_versions')->insert([
            'file_version_id' => $fileVersionId, 'file_id' => $evidence['fileId'], 'object_version_id' => $evidence['objectVersionId'],
            'checksum_sha256' => $evidence['checksumSha256'], 'project_id' => $fileProjectId ?? $fixture['projectId'], 'owning_record_type' => $evidence['owningBusinessVersion']['recordType'],
            'owning_record_id' => $evidence['owningBusinessVersion']['recordId'], 'owning_business_version' => $evidence['owningBusinessVersion']['businessVersion'],
            'lifecycle' => 'original', 'replaces_file_version_id' => null,
        ]);
        DB::table('tender_package_file_versions')->insert([
            'id' => $fileVersionId.'-pin', 'tender_package_id' => $package['recordId'], 'file_version_id' => $fileVersionId,
            'kind' => 'penaltyRules', 'source_ref' => json_encode($sourceOverride + $evidence['owningBusinessVersion'], JSON_THROW_ON_ERROR),
        ]);
    }
}
