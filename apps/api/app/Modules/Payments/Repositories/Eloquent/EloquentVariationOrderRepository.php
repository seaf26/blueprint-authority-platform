<?php

namespace App\Modules\Payments\Repositories\Eloquent;

use App\Modules\Payments\Repositories\Contracts\VariationOrderRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentVariationOrderRepository implements VariationOrderRepository
{
    public function variationOrderForUpdate(string $id): ?object
    {
        return DB::table('payment_variation_orders')->where('id', $id)->lockForUpdate()->first();
    }

    public function versionForUpdate(string $variationOrderId, int $businessVersion): ?object
    {
        return DB::table('payment_variation_order_versions')->where('variation_order_id', $variationOrderId)
            ->where('business_version', $businessVersion)->lockForUpdate()->first();
    }

    public function versionsForVariationOrder(string $variationOrderId): array
    {
        return DB::table('payment_variation_order_versions')->where('variation_order_id', $variationOrderId)
            ->orderBy('business_version')->get()->all();
    }

    public function decisionForVersionAndRoleForUpdate(string $variationOrderId, int $businessVersion, string $role): ?object
    {
        return DB::table('payment_variation_order_decisions')->where('variation_order_id', $variationOrderId)
            ->where('target_business_version', $businessVersion)->where('decision_role', $role)->lockForUpdate()->first();
    }

    public function decisionsForVersion(string $variationOrderId, int $businessVersion): array
    {
        return DB::table('payment_variation_order_decisions')->where('variation_order_id', $variationOrderId)
            ->where('target_business_version', $businessVersion)->orderBy('decision_role')->get()->all();
    }

    public function decisionsForVariationOrder(string $variationOrderId): array
    {
        return DB::table('payment_variation_order_decisions')->where('variation_order_id', $variationOrderId)
            ->orderBy('target_business_version')->orderBy('decision_role')->get()->all();
    }

    public function variationOrdersForContract(string $contractId, string $projectId): array
    {
        return DB::table('payment_variation_orders')->where('contract_id', $contractId)->where('project_id', $projectId)
            ->orderByDesc('created_at')->orderBy('id')->get()->all();
    }

    public function commandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_variation_order_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function createVariationOrder(array $variationOrder): void
    {
        DB::table('payment_variation_orders')->insert($variationOrder);
    }

    public function createVersion(array $version): void
    {
        DB::table('payment_variation_order_versions')->insert($version);
    }

    public function updateCurrentVersion(string $id, array $update): void
    {
        DB::table('payment_variation_orders')->where('id', $id)->update($update);
    }

    public function createDecision(array $decision): void
    {
        DB::table('payment_variation_order_decisions')->insert($decision);
    }

    public function createCommand(array $command): void
    {
        DB::table('payment_variation_order_commands')->insert($command);
    }

    public function appendAudit(array $audit): void
    {
        DB::table('payment_variation_order_audits')->insert($audit);
    }

    public function appendOutboxMessage(array $event): void
    {
        DB::table('outbox_messages')->insert($event);
    }
}
