<?php

namespace Tests\Feature\Contracts;

use Tests\TestCase;

final class ContractCompletionControllerTest extends TestCase
{
    private const CONTRACT = '76000000-0000-0000-0000-000000000011';

    public function test_completion_routes_require_authentication(): void
    {
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/completion-workspace')->assertUnauthorized();
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', [
            'expected_configuration_record_version' => 0,
            'defects_liability_duration_days' => null,
            'defect_closure_authority_role_id' => null,
        ], ['Idempotency-Key' => '76000000-0000-0000-0000-000000000012'])->assertUnauthorized();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/completion-certificates', [], [
            'Idempotency-Key' => '76000000-0000-0000-0000-000000000013',
        ])->assertUnauthorized();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects', [], [
            'Idempotency-Key' => '76000000-0000-0000-0000-000000000014',
        ])->assertUnauthorized();
    }

}
