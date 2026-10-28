<?php

namespace Tests\Unit\Foundation\Authorization;

use App\Modules\Foundation\Authorization\ActionAuthorizationRequest;
use App\Modules\Foundation\Authorization\ActionAuthorizationService;
use App\Modules\Foundation\Authorization\ActionDutySeparationDenial;
use App\Modules\Foundation\Authorization\ActionExecutionGuard;
use App\Modules\Foundation\Authorization\ActionGrant;
use App\Modules\Foundation\Authorization\ActionPolicy;
use App\Modules\Foundation\Authorization\ActionScope;
use App\Modules\Foundation\Authorization\CurrentActor;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ActionAuthorizationServiceTest extends TestCase
{
    #[DataProvider('allowedActionFamilies')]
    public function test_current_actor_with_an_active_exact_grant_is_allowed_for_each_action_family(string $action): void
    {
        $actor = new CurrentActor('actor-1', 'company-1', 'customer-user');
        $scope = new ActionScope('project-1', 'company-1', 'contract-1');
        $request = new ActionAuthorizationRequest($action, $scope, 'record-1');
        $service = new ActionAuthorizationService;

        $decision = $service->decide($actor, $request, [
            new ActionGrant('grant-1', 'actor-1', 'company-1', $scope, 'active', [$action]),
        ]);

        self::assertTrue($decision->allowed);
        self::assertTrue((new ActionPolicy($service))->allows($actor, $request, [
            new ActionGrant('grant-1', 'actor-1', 'company-1', $scope, 'active', [$action]),
        ]));
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function allowedActionFamilies(): iterable
    {
        yield 'submit' => ['shop.submit'];
        yield 'review' => ['shop.decide'];
        yield 'approve' => ['design.ceo.approve'];
        yield 'sign' => ['contract.record-signature'];
        yield 'export' => ['design.evidence.export'];
    }

    #[DataProvider('allowedActionFamilies')]
    public function test_execution_guard_runs_the_api_service_callback_only_when_current_action_is_allowed(string $action): void
    {
        $actor = new CurrentActor('actor-1', 'company-1', 'customer-user');
        $scope = new ActionScope('project-1', 'company-1', 'contract-1');
        $executed = false;

        $decision = (new ActionExecutionGuard(new ActionAuthorizationService))->execute(
            $actor,
            new ActionAuthorizationRequest($action, $scope, 'record-1'),
            [new ActionGrant('grant-1', 'actor-1', 'company-1', $scope, 'active', [$action])],
            static function () use (&$executed): void {
                $executed = true;
            },
        );

        self::assertTrue($decision->allowed);
        self::assertTrue($executed);
    }

    public function test_execution_guard_denies_by_default_without_invoking_the_api_service_callback(): void
    {
        $executed = false;
        $scope = new ActionScope('project-1', 'company-1', 'contract-1');

        $decision = (new ActionExecutionGuard(new ActionAuthorizationService))->execute(
            new CurrentActor('actor-1', 'company-1', 'customer-user'),
            new ActionAuthorizationRequest('shop.submit', $scope, 'record-1'),
            [],
            static function () use (&$executed): void {
                $executed = true;
            },
        );

        self::assertFalse($decision->allowed);
        self::assertFalse($executed);
    }

    public function test_execution_guard_never_invokes_the_callback_for_a_record_duty_separation_denial(): void
    {
        $executed = false;
        $scope = new ActionScope('project-1', 'company-1', 'contract-1');

        $decision = (new ActionExecutionGuard(new ActionAuthorizationService))->execute(
            new CurrentActor('actor-1', 'company-1', 'customer-user'),
            new ActionAuthorizationRequest('shop.decide', $scope, 'shop-record-1', [
                new ActionDutySeparationDenial('shop-record-1', 'actor-1'),
            ]),
            [new ActionGrant('grant-1', 'actor-1', 'company-1', $scope, 'active', ['shop.decide'])],
            static function () use (&$executed): void {
                $executed = true;
            },
        );

        self::assertFalse($decision->allowed);
        self::assertSame('record-duty-separation', $decision->reason);
        self::assertFalse($executed);
    }

    #[DataProvider('nonMatchingGrants')]
    public function test_current_actor_is_denied_when_no_active_exact_grant_matches(ActionGrant $grant): void
    {
        $actor = new CurrentActor('actor-1', 'company-1', 'customer-user');
        $scope = new ActionScope('project-1', 'company-1', 'contract-1');

        $decision = (new ActionAuthorizationService)->decide(
            $actor,
            new ActionAuthorizationRequest('shop.submit', $scope, 'record-1'),
            [$grant],
        );

        self::assertFalse($decision->allowed);
        self::assertSame('no-current-matching-grant', $decision->reason);
    }

    /**
     * @return iterable<string, array{ActionGrant}>
     */
    public static function nonMatchingGrants(): iterable
    {
        $scope = new ActionScope('project-1', 'company-1', 'contract-1');

        yield 'revoked' => [new ActionGrant('grant-1', 'actor-1', 'company-1', $scope, 'revoked', ['shop.submit'])];
        yield 'other actor' => [new ActionGrant('grant-1', 'actor-2', 'company-1', $scope, 'active', ['shop.submit'])];
        yield 'other company' => [new ActionGrant('grant-1', 'actor-1', 'company-2', new ActionScope('project-1', 'company-2', 'contract-1'), 'active', ['shop.submit'])];
        yield 'other scope' => [new ActionGrant('grant-1', 'actor-1', 'company-1', new ActionScope('project-1', 'company-1', 'contract-2'), 'active', ['shop.submit'])];
        yield 'other action' => [new ActionGrant('grant-1', 'actor-1', 'company-1', $scope, 'active', ['shop.decide'])];
    }

    public function test_record_specific_duty_denial_overrides_multiple_permissive_grants(): void
    {
        $actor = new CurrentActor('actor-1', 'company-1', 'customer-user');
        $scope = new ActionScope('project-1', 'company-1', 'contract-1');
        $request = new ActionAuthorizationRequest('shop.decide', $scope, 'shop-record-1', [
            new ActionDutySeparationDenial('shop-record-1', 'actor-1'),
        ]);

        $decision = (new ActionAuthorizationService)->decide($actor, $request, [
            new ActionGrant('grant-1', 'actor-1', 'company-1', $scope, 'active', ['shop.decide']),
            new ActionGrant('grant-2', 'actor-1', 'company-1', $scope, 'active', ['shop.decide']),
        ]);

        self::assertFalse($decision->allowed);
        self::assertSame('record-duty-separation', $decision->reason);
    }

    public function test_duty_denial_for_a_different_record_does_not_block_the_current_record(): void
    {
        $actor = new CurrentActor('actor-1', 'company-1', 'customer-user');
        $scope = new ActionScope('project-1', 'company-1', 'contract-1');
        $request = new ActionAuthorizationRequest('shop.decide', $scope, 'shop-record-2', [
            new ActionDutySeparationDenial('shop-record-1', 'actor-1'),
        ]);

        $decision = (new ActionAuthorizationService)->decide($actor, $request, [
            new ActionGrant('grant-1', 'actor-1', 'company-1', $scope, 'active', ['shop.decide']),
        ]);

        self::assertTrue($decision->allowed);
    }

    #[DataProvider('designDecisionActors')]
    public function test_design_decision_actor_is_denied_for_the_dependent_shop_review(string $designDecisionActorId): void
    {
        $scope = new ActionScope('20000000-0000-4000-8000-000000000001', '30000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001');
        $actor = new CurrentActor($designDecisionActorId, '30000000-0000-0000-0000-000000000001', 'customer-user');
        $request = new ActionAuthorizationRequest(
            'shop.decide',
            $scope,
            '74000000-0000-0000-0000-000000000002',
            [
                new ActionDutySeparationDenial('74000000-0000-0000-0000-000000000002', '50000000-0000-4000-8000-000000000003'),
                new ActionDutySeparationDenial('74000000-0000-0000-0000-000000000002', '50000000-0000-4000-8000-000000000004'),
            ],
        );

        $decision = (new ActionAuthorizationService)->decide($actor, $request, [
            new ActionGrant('reviewer-grant', $designDecisionActorId, '30000000-0000-0000-0000-000000000001', $scope, 'active', ['shop.decide']),
            new ActionGrant('combined-grant', $designDecisionActorId, '30000000-0000-0000-0000-000000000001', $scope, 'active', ['shop.decide', 'design.ceo.approve']),
        ]);

        self::assertFalse($decision->allowed);
        self::assertSame('record-duty-separation', $decision->reason);
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function designDecisionActors(): iterable
    {
        yield 'technical signer' => ['50000000-0000-4000-8000-000000000003'];
        yield 'chief executive approver' => ['50000000-0000-4000-8000-000000000004'];
    }

    public function test_platform_principal_cannot_use_a_matching_project_grant(): void
    {
        $scope = new ActionScope('project-1', 'company-1', 'contract-1');
        $decision = (new ActionAuthorizationService)->decide(
            new CurrentActor('platform-1', null, 'platform-principal'),
            new ActionAuthorizationRequest('shop.submit', $scope, 'record-1'),
            [new ActionGrant('grant-1', 'platform-1', 'company-1', $scope, 'active', ['shop.submit'])],
        );

        self::assertFalse($decision->allowed);
        self::assertSame('no-current-matching-grant', $decision->reason);
    }
}
