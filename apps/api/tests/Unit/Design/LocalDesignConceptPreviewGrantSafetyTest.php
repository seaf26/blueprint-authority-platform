<?php

namespace Tests\Unit\Design;

use PHPUnit\Framework\TestCase;

final class LocalDesignConceptPreviewGrantSafetyTest extends TestCase
{
    public function test_concept_permissions_are_limited_to_the_local_design_preview_roles(): void
    {
        $apiRoot = dirname(__DIR__, 3);
        $seeder = file_get_contents($apiRoot.'/database/seeders/LocalDesignRevisionPreviewSeeder.php');
        $defaultSeeder = file_get_contents($apiRoot.'/database/seeders/DatabaseSeeder.php');

        self::assertIsString($seeder);
        self::assertIsString($defaultSeeder);
        self::assertStringContainsString("'design.concept.submit'", $seeder);
        self::assertStringContainsString("'design.concept.approve'", $seeder);
        self::assertStringContainsString("private const ROLE_ID = 'consultant-discipline-engineer'", $seeder);
        self::assertStringContainsString("'role_id' => 'owner-technical-reviewer'", $seeder);
        self::assertStringContainsString('private function guardLocalDatabase(): void', $seeder);
        self::assertStringContainsString('blueprint_authority_platform_local', $seeder);
        self::assertStringNotContainsString('LocalDesignRevisionPreviewSeeder::class', $defaultSeeder);
    }

    public function test_seed_reruns_only_upgrade_the_known_older_preview_permission_sets(): void
    {
        $seeder = file_get_contents(dirname(__DIR__, 3).'/database/seeders/LocalDesignRevisionPreviewSeeder.php');

        self::assertIsString($seeder);
        self::assertStringContainsString("['design.drawing.register', 'design.revision.upload', 'design.comment.respond', 'design.comment.resolve']", $seeder);
        self::assertStringContainsString("['design.workspace.read', 'design.signoff.record', 'design.comment.raise', 'design.comment.close', 'design.comment.dispute']", $seeder);
        self::assertStringContainsString("'grant_version' => 2", $seeder);
        self::assertStringContainsString("'record_version' => 2", $seeder);
        self::assertStringContainsString('[[1, 1], [2, 2]]', $seeder);
        self::assertStringContainsString('The deterministic Design preview action grant conflicts with another or stale grant.', $seeder);
        self::assertStringContainsString('The deterministic Design Owner Reviewer preview grant conflicts with another or stale grant.', $seeder);
    }
}
