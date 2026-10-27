<?php

namespace App\Modules\Contracts\Repositories\Eloquent;

use App\Modules\Contracts\DTOs\CompletedSiteHandoverSnapshot;
use App\Modules\Contracts\DTOs\ContractWorkItemSnapshot;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Models\Contract;
use App\Modules\Contracts\Repositories\Contracts\ContractSiteHandoverRepository;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class EloquentSiteContractSourceReader implements SiteContractSourceReader
{
    public function __construct(private ContractSiteHandoverRepository $handovers) {}

    public function contractForSite(string $contractId): ?SiteContractSnapshot
    {
        $contract = Contract::query()->find($contractId);
        if ($contract === null) {
            return null;
        }

        return $this->snapshot($contract);
    }

    public function contractForSiteForUpdate(string $contractId): ?SiteContractSnapshot
    {
        $contract = Contract::query()->whereKey($contractId)->lockForUpdate()->first();

        return $contract === null ? null : $this->snapshot($contract);
    }

    private function snapshot(Contract $contract): SiteContractSnapshot
    {
        return new SiteContractSnapshot(
            $contract->id,
            $contract->project_id,
            $contract->owner_company_id,
            $contract->awarded_company_id,
            $contract->terms_file_version_id,
            $contract->state,
            $contract->site_activation,
            $contract->programme_status,
            (int) $contract->business_version,
        );
    }

    public function workItemForSite(string $contractId, string $workItemId, int $contractBusinessVersion): ?ContractWorkItemSnapshot
    {
        $rows = DB::table('contract_work_items as item')
            ->join('contracts as contract', 'contract.id', '=', 'item.contract_id')
            ->where('item.id', $workItemId)
            ->where('item.contract_id', $contractId)
            ->where('item.contract_business_version', $contractBusinessVersion)
            ->whereColumn('item.project_id', 'contract.project_id')
            ->whereColumn('item.contract_business_version', 'contract.business_version')
            ->whereColumn('item.source_file_version_id', 'contract.terms_file_version_id')
            ->get(['item.id', 'item.contract_id', 'item.project_id', 'item.contract_business_version', 'item.source_file_version_id', 'item.source_locator', 'item.item_code', 'item.description', 'item.discipline', 'item.unit', 'item.contracted_quantity', 'item.location']);
        if ($rows->count() !== 1) {
            return null;
        }
        $row = $rows->first();
        if ($row === null) {
            return null;
        }

        return new ContractWorkItemSnapshot(
            $row->id,
            $row->contract_id,
            $row->project_id,
            (int) $row->contract_business_version,
            $row->source_file_version_id,
            $row->source_locator,
            $row->item_code,
            $row->description,
            $row->discipline,
            $row->unit,
            $row->contracted_quantity === null ? null : (string) $row->contracted_quantity,
            $row->location,
        );
    }

    public function workItemForSiteForUpdate(string $contractId, string $workItemId, int $contractBusinessVersion): ?ContractWorkItemSnapshot
    {
        $rows = DB::table('contract_work_items as item')
            ->join('contracts as contract', 'contract.id', '=', 'item.contract_id')
            ->where('item.id', $workItemId)
            ->where('item.contract_id', $contractId)
            ->where('item.contract_business_version', $contractBusinessVersion)
            ->whereColumn('item.project_id', 'contract.project_id')
            ->whereColumn('item.contract_business_version', 'contract.business_version')
            ->whereColumn('item.source_file_version_id', 'contract.terms_file_version_id')
            ->lockForUpdate()
            ->get(['item.id', 'item.contract_id', 'item.project_id', 'item.contract_business_version', 'item.source_file_version_id', 'item.source_locator', 'item.item_code', 'item.description', 'item.discipline', 'item.unit', 'item.contracted_quantity', 'item.location']);
        if ($rows->count() !== 1) {
            return null;
        }
        $row = $rows->first();
        if ($row === null) {
            return null;
        }

        return new ContractWorkItemSnapshot(
            $row->id,
            $row->contract_id,
            $row->project_id,
            (int) $row->contract_business_version,
            $row->source_file_version_id,
            $row->source_locator,
            $row->item_code,
            $row->description,
            $row->discipline,
            $row->unit,
            $row->contracted_quantity === null ? null : (string) $row->contracted_quantity,
            $row->location,
        );
    }

    public function workItemForSiteSourceLocator(string $contractId, string $sourceLocator, int $contractBusinessVersion): ?ContractWorkItemSnapshot
    {
        $rows = DB::table('contract_work_items as item')
            ->join('contracts as contract', 'contract.id', '=', 'item.contract_id')
            ->where('item.source_locator', $sourceLocator)
            ->where('item.contract_id', $contractId)
            ->where('item.contract_business_version', $contractBusinessVersion)
            ->whereColumn('item.project_id', 'contract.project_id')
            ->whereColumn('item.contract_business_version', 'contract.business_version')
            ->whereColumn('item.source_file_version_id', 'contract.terms_file_version_id')
            ->get(['item.id', 'item.contract_id', 'item.project_id', 'item.contract_business_version', 'item.source_file_version_id', 'item.source_locator', 'item.item_code', 'item.description', 'item.discipline', 'item.unit', 'item.contracted_quantity', 'item.location']);
        if ($rows->count() !== 1) {
            return null;
        }
        $row = $rows->first();
        if ($row === null) {
            return null;
        }

        return new ContractWorkItemSnapshot(
            $row->id,
            $row->contract_id,
            $row->project_id,
            (int) $row->contract_business_version,
            $row->source_file_version_id,
            $row->source_locator,
            $row->item_code,
            $row->description,
            $row->discipline,
            $row->unit,
            $row->contracted_quantity === null ? null : (string) $row->contracted_quantity,
            $row->location,
        );
    }

    public function workItemsForSite(string $contractId, int $contractBusinessVersion): array
    {
        $rows = DB::table('contract_work_items as item')
            ->join('contracts as contract', 'contract.id', '=', 'item.contract_id')
            ->where('item.contract_id', $contractId)
            ->where('item.contract_business_version', $contractBusinessVersion)
            ->whereColumn('item.project_id', 'contract.project_id')
            ->whereColumn('item.contract_business_version', 'contract.business_version')
            ->whereColumn('item.source_file_version_id', 'contract.terms_file_version_id')
            ->orderBy('item.item_code')
            ->orderBy('item.id')
            ->get(['item.id', 'item.contract_id', 'item.project_id', 'item.contract_business_version', 'item.source_file_version_id', 'item.source_locator', 'item.item_code', 'item.description', 'item.discipline', 'item.unit', 'item.contracted_quantity', 'item.location']);

        return $rows->map(static fn (object $row): ContractWorkItemSnapshot => new ContractWorkItemSnapshot(
            $row->id,
            $row->contract_id,
            $row->project_id,
            (int) $row->contract_business_version,
            $row->source_file_version_id,
            $row->source_locator,
            $row->item_code,
            $row->description,
            $row->discipline,
            $row->unit,
            $row->contracted_quantity === null ? null : (string) $row->contracted_quantity,
            $row->location,
        ))->all();
    }

    public function completedCurrentHandoverForSite(string $contractId, int $contractBusinessVersion): ?CompletedSiteHandoverSnapshot
    {
        $contract = Contract::query()->find($contractId);
        if ($contract === null || $contract->state !== 'Active' || $contract->site_activation !== 'Available'
            || (int) $contract->business_version !== $contractBusinessVersion) {
            return null;
        }

        $handover = $this->handovers->currentHandover($contractId);
        if ($handover === null || (int) $handover['contract_business_version'] !== $contractBusinessVersion) {
            return null;
        }

        $roles = $this->handovers->signatureRoles($handover['id']);
        sort($roles);
        if ($roles !== ['contractor-site-manager', 'execution-resident-engineer', 'owner-project-manager']) {
            return null;
        }

        return new CompletedSiteHandoverSnapshot(
            $handover['handover_id'],
            $handover['id'],
            (int) $handover['business_version'],
            (int) $handover['contract_business_version'],
            $roles,
        );
    }

    public function activeExecutionAppointmentId(string $companyId, string $projectId, string $contractId, Carbon $at): ?string
    {
        $id = DB::table('execution_appointments as appointment')
            ->join('contracts', 'contracts.id', '=', 'appointment.contract_id')
            ->where('appointment.company_id', $companyId)
            ->where('appointment.project_id', $projectId)
            ->where('appointment.contract_id', $contractId)
            ->where('contracts.project_id', $projectId)
            ->where('contracts.state', 'Active')
            ->where('appointment.status', 'active')
            ->where('appointment.effective_from', '<=', $at)
            ->where('appointment.effective_until', '>', $at)
            ->orderByDesc('appointment.effective_from')
            ->value('appointment.id');

        return is_string($id) ? $id : null;
    }
}
