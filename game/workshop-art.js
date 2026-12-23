"use strict";
// Approved demo art; layout-only adapter for the production engine.
(() => {
const keys = ["ice_scale", "dim_crystal", "rune_cloth", "key_core", "key", "stone_fragment", "glowing_dust", "metal_plate", "tablet_core", "tablet", "dense_cloth", "beast_leather", "stable_stone", "cloak_core", "cloak", "strange_glass", "copper_wire", "weak_energy", "anomaly_core", "anomaly_stabilizer", "amulet_fragment", "silver_thread", "magic_essence", "amulet_core", "eola_amulet", "tree_bark", "dark_feather", "stone_symbol", "order_core", "order_sign", "fire_core", "fire_emblem", "broken_persik", "power_cell", "persik_prime", "identity_chip", "forged_document", "alt_city_pass", "carbon_shard", "copper_circuit", "enriched_carbon", "jammer_core", "stealth_jammer", "archive_key", "tower_pass", "memory_fragment", "raya_memory", "imperial_cipher", "rehoboam_fragment", "jdh_cipher", "time_ash", "echo_thread", "cracked_hourglass", "void_gear", "paradox_glass", "memory_sand", "time_core", "time_key", "echo_compass", "echo_seal", "prison_core", "prison_seal", "sun_sand", "black_obsidian", "sacred_oil", "gold_thread", "scarab_shell", "flame_heart", "altar_core", "thirteen_candle", "sun_disc", "scarab_emblem", "oath_core", "oath_seal", "broken_mask", "data_tape", "synth_chip", "memory_film", "servo_motor", "code_fragment", "campus_core", "campus_pass", "automaton_core", "automaton_key", "mask_core", "jdh_mask", "cosmic_dust", "star_ore", "gravity_crystal", "void_ink", "origin_seed", "resonance_shell", "cosmic_core", "cosmic_lens", "heart_core", "heart_fragment", "origin_core", "origin_key", "bunker_scrap", "filter_mesh", "skint_blood", "branch_map", "time_cell", "containment_glass", "filter_core", "shelter_filter", "branch_core", "branch_anchor", "mother_core", "first_mother_vial", "workshop_ore", "gear_spring", "blueprint", "arcane_alloy", "living_core", "crystal_logic", "mk47_core", "mk47_module", "workshop_core", "workshop_key", "evolution_core", "evolution_blueprint", "forge", "worlds", "quests", "profile", "summon", "anti", "expedition"];
const indexes = new Map(keys.map((id,i)=>[id,i]));
function sprite(id, level=0, tier=0) {
  const i=indexes.get(id);
  if(i===undefined) return "";
  const x=(i%12)*100/11,y=Math.floor(i/12)*100/10;
  const badge=tier || level ? '<b class="workshop-item-level">'+(tier?'◆'+(Number(tier)+1)+' ':'')+(level?'+'+Number(level):'')+'</b>' : '';
  return '<span class="workshop-sprite" aria-hidden="true" style="--loot-x:'+x+'%;--loot-y:'+y+'%"></span>'+badge;
}
window.LoWorkshopArt=Object.freeze({sprite});
})();
