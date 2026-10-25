<?php

use App\Modules\Foundation\Providers\FoundationServiceProvider;
use App\Modules\IdentityAccess\Providers\IdentityAccessServiceProvider;
use App\Providers\AppServiceProvider;

return [
    AppServiceProvider::class,
    FoundationServiceProvider::class,
    IdentityAccessServiceProvider::class,
];
