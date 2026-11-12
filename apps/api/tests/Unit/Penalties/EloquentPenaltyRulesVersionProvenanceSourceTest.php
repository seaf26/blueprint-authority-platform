<?php

namespace Tests\Unit\Penalties;

use App\Modules\Penalties\Repositories\Eloquent\EloquentPenaltyRulesVersionProvenanceSource;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class EloquentPenaltyRulesVersionProvenanceSourceTest extends TestCase
{
    private const CONNECTION = 'penalty_rules_provenance_source_test';

    private string $previousConnection;

    protected function setUp(): void
    {
        parent::setUp();

        $this->previousConnection = DB::getDefaultConnection();
        config()->set('database.connections.'.self::CONNECTION, ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']);
        DB::purge(self::CONNECTION);
        DB::setDefaultConnection(self::CONNECTION);
        $migration = require dirname(__DIR__, 3).'/database/migrations/2026_11_09_000000_create_penalty_rule_version_provenance_sources.php';
        $runUp = is_object($migration) ? [$migration, 'up'] : null;
        if (! is_callable($runUp)) {
            throw new \LogicException('Penalty rules provenance migration must expose an up method.');
        }
        $runUp();
    }

    protected function tearDown(): void
    {
        DB::disconnect(self::CONNECTION);
        DB::purge(self::CONNECTION);
        DB::setDefaultConnection($this->previousConnection);

        parent::tearDown();
    }

    public function test_it_reads_penalties_owned_rules_version_metadata_from_the_phase_integration_fixture(): void
    {
        $fixture = $this->fixture();
        $this->seedFixtureSource($fixture);

        $source = (new EloquentPenaltyRulesVersionProvenanceSource)->findExactForTenderPackage($fixture['tender']['packageRef']['recordId']);

        self::assertNotNull($source);
        self::assertTrue($source->isWellFormed());
        self::assertSame($fixture['penalties']['suppliedRulesVersions'][0]['ref']['recordId'], $source->rulesRecordId);
        self::assertSame($fixture['penalties']['suppliedRulesVersions'][0]['ref']['businessVersion'], $source->rulesBusinessVersion);
        self::assertSame($fixture['tender']['issuedPenaltyEvidence']['checksumSha256'], $source->issuedChecksumSha256);
    }

    public function test_it_fails_closed_for_missing_or_duplicate_penalties_sources(): void
    {
        $fixture = $this->fixture();
        $reader = new EloquentPenaltyRulesVersionProvenanceSource;
        $packageId = $fixture['tender']['packageRef']['recordId'];

        self::assertNull($reader->findExactForTenderPackage($packageId));

        $this->seedFixtureSource($fixture);
        $this->seedFixtureSource($fixture, 'duplicate-source-id');

        self::assertNull($reader->findExactForTenderPackage($packageId));
    }

    public function test_it_fails_closed_for_non_integer_business_versions(): void
    {
        $fixture = $this->fixture();
        $this->seedFixtureSource($fixture, 'malformed-source-id', ['package_business_version' => 7.5]);

        self::assertNull((new EloquentPenaltyRulesVersionProvenanceSource)->findExactForTenderPackage($fixture['tender']['packageRef']['recordId']));
    }

    public function test_the_penalties_source_is_immutable_after_registration(): void
    {
        $fixture = $this->fixture();
        $this->seedFixtureSource($fixture);

        $updateRejected = false;
        try {
            DB::table('penalty_rule_version_provenance_sources')->where('id', 'penalty-rules-source')->update(['rules_business_version' => 2]);
        } catch (QueryException) {
            $updateRejected = true;
        }

        self::assertTrue($updateRejected);
        $this->expectException(QueryException::class);
        DB::table('penalty_rule_version_provenance_sources')->where('id', 'penalty-rules-source')->delete();
    }

    /** @return array<string,mixed> */
    private function fixture(): array
    {
        $path = dirname(__DIR__, 5).'/contracts/fixtures/phase-integration.fixture.json';

        return json_decode((string) file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
    }

    /** @param array<string,mixed> $fixture */
    private function seedFixtureSource(array $fixture, string $id = 'penalty-rules-source', array $overrides = []): void
    {
        $source = $fixture['penalties']['suppliedRulesVersions'][0];
        $evidence = $source['issuedEvidence'];
        DB::table('penalty_rule_version_provenance_sources')->insert(array_replace([
            'id' => $id,
            'project_id' => $source['projectId'],
            'tender_package_id' => $source['packageRef']['recordId'],
            'package_business_version' => $source['packageRef']['businessVersion'],
            'rules_record_type' => $source['ref']['recordType'],
            'rules_record_id' => $source['ref']['recordId'],
            'rules_business_version' => $source['ref']['businessVersion'],
            'issued_file_version_id' => $source['issuedFileVersionId'],
            'issued_file_id' => $evidence['fileId'],
            'issued_object_version_id' => $evidence['objectVersionId'],
            'issued_checksum_sha256' => $evidence['checksumSha256'],
            'owning_record_type' => $evidence['owningBusinessVersion']['recordType'],
            'owning_record_id' => $evidence['owningBusinessVersion']['recordId'],
            'owning_business_version' => $evidence['owningBusinessVersion']['businessVersion'],
            'created_at' => now(),
        ], $overrides));
    }
}
