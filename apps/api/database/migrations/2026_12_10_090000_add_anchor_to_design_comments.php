<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Owner, 10 Dec 2026: a reviewer can pin a comment to a spot on the drawing. The spot is the drawing viewer's own
// point (x, y, z), stored like a site note's anchor. Optional: comments without a spot stay as they are.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('design_comments', function (Blueprint $table): void {
            $table->json('anchor')->nullable()->after('text');
        });
    }

    public function down(): void
    {
        Schema::table('design_comments', function (Blueprint $table): void {
            $table->dropColumn('anchor');
        });
    }
};
