<?php

namespace App\Modules\Payments\Providers;

use App\Modules\Payments\Contracts\AdvancePaymentReader;
use App\Modules\Payments\Repositories\Contracts\IpcClaimDraftRepository;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;
use App\Modules\Payments\Repositories\Contracts\IpcPaymentStatusHistoryReader;
use App\Modules\Payments\Repositories\Contracts\IpcQsDecisionHistoryReader;
use App\Modules\Payments\Repositories\Contracts\IpcReCertificationHistoryReader;
use App\Modules\Payments\Repositories\Contracts\VariationOrderRepository;
use App\Modules\Payments\Repositories\Eloquent\EloquentIpcClaimDraftRepository;
use App\Modules\Payments\Repositories\Eloquent\EloquentIpcClaimRepository;
use App\Modules\Payments\Repositories\Eloquent\EloquentIpcInstallmentLedgerRepository;
use App\Modules\Payments\Repositories\Eloquent\EloquentIpcPaymentStatusHistoryReader;
use App\Modules\Payments\Repositories\Eloquent\EloquentIpcQsDecisionHistoryReader;
use App\Modules\Payments\Repositories\Eloquent\EloquentIpcReCertificationHistoryReader;
use App\Modules\Payments\Repositories\Eloquent\EloquentVariationOrderRepository;
use App\Modules\Payments\Services\ContractPaymentStepNoticeResolver;
use App\Modules\Payments\Services\PaymentIpcOwnerDisputeResponseNoticeResolver;
use App\Modules\Payments\Services\PaymentIpcOwnerInstructionNoticeResolver;
use App\Modules\Payments\Services\PaymentIpcQuantityDecisionNoticeResolver;
use App\Modules\Payments\Services\PaymentIpcRecertificationNoticeResolver;
use App\Modules\Payments\Services\PaymentIpcReturnedToQsNoticeResolver;
use App\Modules\Payments\Services\PaymentVariationOrderDecisionNoticeResolver;
use App\Modules\Payments\Services\VariationClaimStepNoticeResolver;
use App\Modules\Payments\Services\VerifiedAdvancePayment;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\ServiceProvider;

final class PaymentsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->tag(PaymentIpcQuantityDecisionNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(PaymentIpcRecertificationNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(PaymentIpcReturnedToQsNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(PaymentIpcOwnerDisputeResponseNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(PaymentIpcOwnerInstructionNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(PaymentVariationOrderDecisionNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(ContractPaymentStepNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(VariationClaimStepNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->bind(AdvancePaymentReader::class, VerifiedAdvancePayment::class);
        $this->app->bind(IpcClaimRepository::class, EloquentIpcClaimRepository::class);
        $this->app->bind(IpcClaimDraftRepository::class, EloquentIpcClaimDraftRepository::class);
        $this->app->bind(IpcInstallmentLedgerRepository::class, EloquentIpcInstallmentLedgerRepository::class);
        $this->app->bind(IpcPaymentStatusHistoryReader::class, EloquentIpcPaymentStatusHistoryReader::class);
        $this->app->bind(IpcReCertificationHistoryReader::class, EloquentIpcReCertificationHistoryReader::class);
        $this->app->bind(IpcQsDecisionHistoryReader::class, EloquentIpcQsDecisionHistoryReader::class);
        $this->app->bind(VariationOrderRepository::class, EloquentVariationOrderRepository::class);
    }
}
