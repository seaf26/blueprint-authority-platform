<?php

namespace App\Modules\Foundation\Services;

use App\Modules\Foundation\Repositories\Contracts\FoundationStatusRepository;

final readonly class FoundationHealthService
{
    public function __construct(private FoundationStatusRepository $statusRepository) {}

    /**
     * @return array{service: string, status: string}
     */
    public function status(): array
    {
        return [
            'service' => 'blueprint-authority-api',
            'status' => $this->statusRepository->databaseIsReachable() ? 'ok' : 'unavailable',
        ];
    }
}
