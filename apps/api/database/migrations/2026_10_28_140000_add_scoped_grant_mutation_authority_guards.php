<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customer_account_capabilities', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('capability', 96);
            $table->string('status', 16);
            $table->timestampTz('effective_from');
            $table->timestampTz('effective_until');
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['customer_account_id', 'company_id', 'capability', 'status', 'effective_from', 'effective_until'], 'customer_account_capability_current_lookup');
        });

        $driver = DB::connection()->getDriverName();
        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER scoped_access_grant_histories_immutable_update BEFORE UPDATE ON scoped_access_grant_histories BEGIN SELECT RAISE(ABORT, 'Scoped grant history is append-only'); END");
            DB::unprepared("CREATE TRIGGER scoped_access_grant_histories_immutable_delete BEFORE DELETE ON scoped_access_grant_histories BEGIN SELECT RAISE(ABORT, 'Scoped grant history is append-only'); END");
        } elseif (in_array($driver, ['mysql', 'mariadb'], true)) {
            DB::unprepared("CREATE TRIGGER scoped_access_grant_histories_immutable_update BEFORE UPDATE ON scoped_access_grant_histories FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Scoped grant history is append-only'");
            DB::unprepared("CREATE TRIGGER scoped_access_grant_histories_immutable_delete BEFORE DELETE ON scoped_access_grant_histories FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Scoped grant history is append-only'");
        } else {
            throw new RuntimeException('Scoped grant history immutability requires MySQL or SQLite.');
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS scoped_access_grant_histories_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS scoped_access_grant_histories_immutable_delete');
        Schema::dropIfExists('customer_account_capabilities');
    }
};
