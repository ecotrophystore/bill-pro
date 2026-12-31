// Dev-only preview of the new team screens with sample data (no login).
import React from 'react';
import { ProductionStepper } from '../../components/Production/ProductionStepper';
import { PhoneAppCard } from '../../components/Team/PhoneAppCard';
import { GmailCard } from '../../components/Team/GmailCard';

const lead = {
  id: 'demo', name: 'TEST – Vaiyapuri School', required_quantity: 132, status: 'production',
  production_current_step_id: 'uv_print_laser_engraving',
  production_batch_stages: [
    { id: 'cutting_files_ready', name: 'Cutting files ready', order: 1, target_quantity: 132, completed_quantity: 132, done_at: Date.now() - 86400e3 * 2, done_by: 'Ravi', board_stage_id: 'material_prep' },
    { id: 'wooden_bases_cut', name: 'Wooden bases cut', order: 2, target_quantity: 132, completed_quantity: 132, done_at: Date.now() - 86400e3, done_by: 'Ravi', board_stage_id: 'material_prep' },
    { id: 'acrylic_tops_cut_and_polished_with_extra_long_name_for_testing_wrap', name: 'Acrylic tops cut and polished, edges flame-finished for the gold-foil batch', order: 3, target_quantity: 132, completed_quantity: 120, done_at: Date.now() - 3600e3, done_by: 'Aleksandra Wiśniewska-Kowalczyk', board_stage_id: 'material_prep' },
    { id: 'uv_print_laser_engraving', name: 'UV print / laser engraving', order: 4, target_quantity: 132, completed_quantity: 40, board_stage_id: 'uv_laser_engraving' },
    { id: 'assembly', name: 'Assembly', order: 5, target_quantity: 132, completed_quantity: 0, board_stage_id: 'assembly_polish' },
    { id: 'gold_foil', name: 'Gold foil sticker', order: 6, target_quantity: 132, completed_quantity: 0 },
    { id: 'packed', name: 'Packed, ready for dispatch', order: 7, target_quantity: 132, completed_quantity: 0, board_stage_id: 'ready_for_dispatch' },
  ],
};

export default function TeamPreview() {
  return (
    <div className="min-h-screen bg-surface">
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        <h1 className="text-xl font-bold text-ink">Team screens preview (dev only)</h1>
        <ProductionStepper lead={lead} />
        <ProductionStepper lead={{ id: 'new', name: 'New order', required_quantity: 1 }} />
        <GmailCard uid="demo-user" />
        <PhoneAppCard uid="demo-user" />
      </div>
    </div>
  );
}
