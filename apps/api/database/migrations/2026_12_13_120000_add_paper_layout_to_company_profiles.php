<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Paper layout (owner request 2026-12-13): each company chooses where its own logo sits at the top of the papers its
 * people print (left, centre or right) and whether the logo of another party of the contract (owner, consultant or
 * contractor) prints on the other side. Null keeps the standard layout: consultant on the left, owner on the right.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('company_profiles', function (Blueprint $table): void {
            $table->string('logo_position', 10)->nullable()->after('logo_base64');
            $table->string('second_logo', 12)->nullable()->after('logo_position');
        });
    }

    public function down(): void
    {
        Schema::table('company_profiles', function (Blueprint $table): void {
            $table->dropColumn(['logo_position', 'second_logo']);
        });
    }
};
