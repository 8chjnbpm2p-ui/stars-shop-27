"use strict";

// Local vector sprites: each shape is hand drawn on a 64×64 grid.
(() => {
  const moods = [
    ["#a9f6fc","#42adbd","#285c83"], ["#f1bef8","#b36ec0","#634888"],
    ["#a8ffe1","#55bdae","#276478"], ["#cdd4ff","#8599f9","#504f9e"],
    ["#fff0ad","#ecab50","#945851"], ["#c1f3b4","#61b880","#387681"],
    ["#e8cfea","#a47be2","#583a94"], ["#f7bda7","#e37d72","#994663"],
    ["#b6f3ff","#6daacf","#40648e"]
  ];
  const ch = {
    shard:`<path d="M5 37 32 6 55 18 61 39 34 58 11 52Z" fill="C"/><path d="M5 37 32 6 38 31 16 47Z" fill="A"/><path d="M38 31 55 18 61 39 34 58Z" fill="B"/><path d="m16 47 22-16-2 15-12 8" fill="D" opacity=".55"/><path d="m24 22 7-8m18 27 5-4" stroke="W" opacity=".8"/>`,
    crystal:`<path d="M32 3 52 16 59 38 44 58H20L5 38 12 16Z" fill="C"/><path d="M32 3v23L12 16 5 38l27-12v32L20 58 5 38" fill="B"/><path d="M32 3 52 16 32 26 12 16Z" fill="A"/><path d="m32 26 27 12-15 20H32Z" fill="B"/><path d="m16 22 8 4-11 13m26-25 5 3" stroke="W"/>`,
    cloth:`<path d="m10 11 37-6 10 12-3 36-36 6L6 46Z" fill="B"/><path d="m10 11 37-6-4 14 14-2-3 36-11-8-30 6L6 46Z" fill="C"/><path d="M16 20 38 16 44 22 40 43 17 47Z" fill="A"/><path d="M26 39V26l9-4v12l-9 5-5-5 15-7" fill="none" stroke="C"/><path d="M15 52v4m9-5v5m9-8v6" stroke="W"/>`,
    thread:`<path d="M15 13Q32 5 48 13v37Q32 59 15 50Z" fill="C"/><path d="M15 19h33v25H15Z" fill="B"/><path d="m15 26 33-9m-33 16 33-8m-33 16 33-8m-33 15 33-7" stroke="A"/><path d="M15 13Q32 5 48 13q-16 8-33 0Z" fill="A"/><path d="M48 38q18 1 11 14Q53 58 44 53" fill="none" stroke="W"/>`,
    key:`<path d="M7 25 25 6l13 6 3 14-6 7 21 15v11H45v-8h-9v-7l-6-4-9 4L8 38Z" fill="C"/><path d="M9 22 24 6l13 6v14l-7 8 24 17v4h-7v-7h-8v-6l-12-8-8 7L8 35Z" fill="B"/><path d="m14 22 12-9 6 4v7l-8 7-9-3Z" fill="A"/><path d="m22 20 4-3 3 3-4 5-4-1Z" fill="D"/>`,
    stone:`<path d="m5 43 8-22 16-12 19 5 12 24-9 16-28 4Z" fill="C"/><path d="m5 43 8-22 16-12 7 20-13 13Z" fill="B"/><path d="m29 9 19 5 12 24-24-9Z" fill="A"/><path d="m23 42 13-13 24 9-9 16-28 4Z" fill="B"/><path d="m10 39 13-16m22 22 7-4m-21 7 5-7" stroke="W" opacity=".45"/>`,
    dust:`<path d="m31 8 4 15 12 8-12 5-4 17-5-17-12-5 12-8Z" fill="A"/><path d="m15 8 3 8-3 6-4-6ZM49 11l2 7 7 2-7 4-2 6-3-7-6-3 7-2Z" fill="B"/><circle cx="11" cy="43" r="4" fill="B"/><circle cx="47" cy="43" r="5" fill="C"/><circle cx="42" cy="56" r="3" fill="A"/><path d="m30 19 2 11 6 1-7 4-2 9Z" fill="W"/>`,
    plate:`<path d="m8 16 39-9 10 14v27l-36 9L8 43Z" fill="C"/><path d="m8 16 39-9 10 14-37 10Z" fill="A"/><path d="m20 31 37-10v27l-36 9Z" fill="B"/><path d="m28 39 22-6m-20 13 14-4" stroke="A"/><circle cx="25" cy="34" r="2" fill="D"/><circle cx="51" cy="43" r="2" fill="D"/>`,
    tablet:`<path d="m14 7 36 2 7 9-4 37-8 4-32-3-5-11Z" fill="C"/><path d="m16 10 31 2 6 6-5 35-31-1-4-7Z" fill="A"/><path d="M23 18v12m0-7 9 3m6-7 5 8-6 5m-14 3 5 11 6-11m4 10 5 2" fill="none" stroke="C"/><path d="M17 56h30M54 23l-4 26" stroke="B"/>`,
    cloak:`<path d="M12 19 21 8l11 6 11-6 9 11 10 33-17 7-13-8-13 8L2 52Z" fill="C"/><path d="M21 11 32 15 22 29 18 49 6 53l10-31Z" fill="B"/><path d="M43 11 32 15 42 29 46 49l12 4-10-31Z" fill="B"/><path d="m21 10 11 4 11-4-3 9-8 8-8-8Z" fill="A"/><path d="M32 30v17" stroke="W" opacity=".55"/><path d="m29 25 3-4 3 4-3 4Z" fill="W"/>`,
    bottle:`<path d="M23 5h18v13l14 18v13l-9 9H18l-9-9V36l14-18Z" fill="C"/><path d="M25 14h14v11l10 14v10l-6 5H21l-6-5V39l10-14Z" fill="A"/><path d="M15 41q9-8 17-2t17 1v9l-6 5H21l-6-5Z" fill="B"/><path d="M25 6h14v9H25Z" fill="B"/><path d="M23 32q-6 4-5 12" fill="none" stroke="W"/><circle cx="37" cy="45" r="3" fill="W" opacity=".75"/>`,
    seal:`<path d="m32 4 9 9 13 2 1 13 6 9-7 11-12 2-10 10-10-10-12-2-7-11 6-9 1-13 13-2Z" fill="C"/><circle cx="32" cy="32" r="20" fill="A"/><circle cx="32" cy="32" r="15" fill="B"/><path d="m32 17 5 12 11 3-11 4-5 12-4-12-12-4 12-3Z" fill="A"/><circle cx="32" cy="32" r="5" fill="W"/>`,
    gear:`<path d="m27 5 11 0 3 8 6 3 8-2 5 9-5 7v7l5 7-5 9-9-2-5 3-3 7H27l-3-7-6-3-8 2-5-9 5-7v-7l-5-7 5-9 8 2 6-3Z" fill="B"/><circle cx="32" cy="33" r="17" fill="A"/><circle cx="32" cy="33" r="9" fill="C"/><path d="m22 24 7-5m13 24-6 3" stroke="W"/>`,
    core:`<path d="m32 5 22 13 7 24-11 14H14L3 42l7-24Z" fill="C"/><path d="m32 12 16 11 6 17-9 11H19l-9-11 6-17Z" fill="B"/><path d="m32 17 13 12-4 15-9 6-9-6-4-15Z" fill="A"/><path d="m32 17-4 16 4 17 9-6 4-15Z" fill="W" opacity=".6"/><path d="M12 29h5m29 15h6" stroke="A"/>`,
    leaf:`<path d="M7 51Q2 21 23 10q13-7 32-5 6 21-1 35-9 22-40 19Z" fill="C"/><path d="M11 46Q8 23 26 13q11-6 27-6 4 16-2 28-8 18-34 20Z" fill="B"/><path d="M10 55 48 13m-28 31 22-3M35 28l-5-12M24 38l-8-11m22-2 15-2" stroke="A" fill="none"/>`,
    feather:`<path d="M5 58 11 28 28 12 56 5q5 14-1 25L42 34l8 3L35 50 13 52Z" fill="C"/><path d="M12 47 17 29 31 15 55 7q4 10-1 20L30 33l16 5-12 10Z" fill="B"/><path d="m7 58 35-39m-9 10 15-6m-23 13-3-11" stroke="A" fill="none"/>`,
    flame:`<path d="M33 3q10 16 9 24l6-8q10 16 10 24c0 11-10 18-25 18S8 54 8 42q0-12 12-23l-1 15Q31 25 33 3Z" fill="C"/><path d="M33 12q5 13 2 22l11-8q8 11 7 17c0 10-8 15-21 15s-19-6-19-15q0-6 5-11l4 8Q33 34 33 12Z" fill="B"/><path d="M36 31q2 8 8 13c4 7-3 14-11 14-9 0-13-6-10-12l6-8v7Z" fill="A"/><path d="m32 48-3 5 4 3 5-2Z" fill="W"/>`,
    chip:`<path d="M11 17h42v33H11Z" fill="C"/><path d="M16 21h32v24H16Z" fill="B"/><path d="M24 27h16v13H24Z" fill="A"/><path d="M3 23h8m-8 9h8m-8 9h8m42-18h8m-8 9h8m-8 9h8M23 9v8m9-8v8m9-8v8m-18 33v8m9-8v8m9-8v8" stroke="A"/><path d="m27 30 3 6 7-6" fill="none" stroke="C"/>`,
    battery:`<path d="M23 5h18v8h9v42l-6 5H20l-6-5V13h9Z" fill="C"/><path d="M19 18h26v34H19Z" fill="A"/><path d="M23 47h18v5H23Zm0-9h18v6H23Zm0-9h18v6H23Z" fill="B"/><path d="m33 21-5 9h6l-2 8 8-12h-6Z" fill="W"/>`,
    page:`<path d="m13 6 30 0 11 11v38l-6 4H12L7 53V12Z" fill="C"/><path d="M13 10h27l10 10v32H13Z" fill="A"/><path d="M40 11v10h10Z" fill="B"/><path d="M19 24h15m-15 8h24m-24 7h20m-20 7h14" stroke="C"/><path d="m38 42 6 2-3 6-6-2Z" fill="B"/>`,
    hourglass:`<path d="M13 7h38v9l-6 4-4 13 6 10 4 5v9H13v-9l7-5 4-10-5-13-6-4Z" fill="C"/><path d="M21 18h22l-5 11-4 4 7 9 4 5H19l6-6 3-8-4-4Z" fill="A"/><path d="m23 23 16 0-6 8-3 3 1 4 10 9H22l8-8-1-5Z" fill="B"/><path d="M16 11h32M16 52h32" stroke="B"/>`,
    mask:`<path d="M9 16 23 7h18l14 9 4 15-10 18-17 11-17-11L5 31Z" fill="C"/><path d="m12 18 13-7h14l13 7 1 14-8 15-13 8-13-8-8-15Z" fill="B"/><path d="M13 22h13l6 9 6-9h13l-3 10-9 5-7-5-7 5-9-5Z" fill="A"/><path d="m29 44 3 3 3-3" stroke="W" fill="none"/>`,
    heart:`<path d="M32 57 8 36Q-2 21 11 11q12-8 21 2 10-10 22-2 13 10 3 25Z" fill="C"/><path d="M32 51 12 33Q4 22 14 15q10-6 18 5 8-11 18-5 10 7 2 18Z" fill="B"/><path d="M16 23q6-7 12 3l-5 7Z" fill="A"/><path d="M31 30l5 5 9-9-5 12-7 7Z" fill="W" opacity=".75"/>`,
    shell:`<path d="M5 38Q7 7 34 6q28 0 27 28L44 55l-21 4Z" fill="C"/><path d="M11 34Q13 11 34 10q22 0 22 22L42 50l-17 4Z" fill="B"/><path d="M26 53Q-1 23 30 14q24-6 22 16Q48 48 28 40q-7-4 1-13 8-6 10 3" fill="none" stroke="A"/>`,
    lock:`<path d="M19 28V18a13 13 0 0 1 26 0v10m-21 0V18a8 8 0 1 1 16 0v10" fill="none" stroke="A"/><rect x="13" y="27" width="38" height="29" rx="6" fill="B"/><path d="M32 36a4 4 0 0 1 2 8v5h-4v-5a4 4 0 0 1 2-8Z" fill="A"/>`,
    coin:`<path d="M37 9c13 0 21 9 21 22s-8 22-21 22H25V9Z" fill="C"/><circle cx="27" cy="31" r="22" fill="B"/><circle cx="27" cy="31" r="17" fill="A"/><path d="m27 18 4 9 9 4-9 4-4 9-4-9-9-4 9-4Z" fill="B"/><path d="m27 25 6 6-6 6-6-6Z" fill="W"/><path d="M10 19 14 15m30 30 8-7" stroke="W"/>`,
    person:`<path d="M10 58v-7q0-14 16-17h12q16 3 16 17v7Z" fill="B"/><path d="M20 24q0-16 12-16t12 16q0 12-12 12t-12-12Z" fill="A"/><path d="M16 54v-4q1-8 10-10" fill="none" stroke="W"/>`
  };
  const sets = [
    "ice_scale dim_crystal rune_cloth key_core key stone_fragment glowing_dust metal_plate tablet_core tablet dense_cloth beast_leather stable_stone cloak_core cloak",
    "strange_glass copper_wire weak_energy anomaly_core anomaly_stabilizer amulet_fragment silver_thread magic_essence amulet_core eola_amulet tree_bark dark_feather stone_symbol order_core order_sign fire_core fire_emblem",
    "broken_persik power_cell persik_prime identity_chip forged_document alt_city_pass carbon_shard copper_circuit enriched_carbon jammer_core stealth_jammer archive_key tower_pass memory_fragment raya_memory imperial_cipher rehoboam_fragment jdh_cipher",
    "time_ash echo_thread cracked_hourglass void_gear paradox_glass memory_sand time_core time_key echo_compass echo_seal prison_core prison_seal",
    "sun_sand black_obsidian sacred_oil gold_thread scarab_shell flame_heart altar_core thirteen_candle sun_disc scarab_emblem oath_core oath_seal",
    "broken_mask data_tape synth_chip memory_film servo_motor code_fragment campus_core campus_pass automaton_core automaton_key mask_core jdh_mask",
    "cosmic_dust star_ore gravity_crystal void_ink origin_seed resonance_shell cosmic_core cosmic_lens heart_core heart_fragment origin_core origin_key",
    "bunker_scrap filter_mesh skint_blood branch_map time_cell containment_glass filter_core shelter_filter branch_core branch_anchor mother_core first_mother_vial",
    "workshop_ore gear_spring blueprint arcane_alloy living_core crystal_logic mk47_core mk47_module workshop_core workshop_key evolution_core evolution_blueprint"
  ];
  const molds = [
    "shard crystal cloth key key stone dust plate tablet tablet cloth leaf crystal cloth cloak",
    "shard thread crystal gear core seal thread dust core seal leaf feather stone core seal flame flame",
    "mask battery mask chip page page stone chip crystal gear chip key seal shard core tablet shard page",
    "hourglass thread hourglass gear shard bottle core key seal seal gear lock",
    "dust stone bottle thread shell flame core flame seal seal page seal",
    "mask chip chip page gear tablet core page core key mask mask",
    "dust stone crystal bottle leaf shell core crystal heart heart core key",
    "plate cloth bottle page battery shard core gear gear leaf bottle bottle",
    "stone gear page plate heart crystal gear mask core key tablet page"
  ];
  const recipes = Object.create(null);
  sets.forEach((s,w) => s.split(" ").forEach((id,i)=>{recipes[id]=[w,molds[w].split(" ")[i],i]}));
  const controls={forge:[1,"gear",1],worlds:[3,"core",1],quests:[4,"page",1],profile:[6,"person",1],summon:[4,"dust",1],anti:[6,"core",2],lock:[6,"lock",1],expedition:[2,"seal",1],skint:[4,"coin",0]};
  const cache = new Map();
  function sprite(id, upgrade = 0, tier = 0) {
    const k=[id,upgrade,tier].join(":"), prior=cache.get(k);
    if(prior)return prior;
    const [world,shape,rank] = recipes[id] || controls[id] || [0,"crystal",0];
    const [light,mid,deep] = moods[world];
    const shades=[light,mid,deep];
    // Items in one family retain their shape language but differ in accent, finish and markings.
    const variant=(rank+world*2)%3;
    const colors={A:shades[variant===1?1:0],B:shades[variant===1?2:1],C:deep,D:"#10172d",W:"#faf2d9"};
    const svg=(ch[shape]||ch.crystal).replace(/([="])([ABCDW])(?=")/g,(_,p,c)=>p+colors[c]);
    const r=(rank%4)+1, tip=(upgrade||tier)?'<path d="M5 5h10M5 5v10M59 5H49M59 5v10M5 59h10M5 59V49M59 59H49M59 59V49" fill="none" stroke="'+(tier?'#ffcd81':light)+'" stroke-width="2"/>' : '';
    const pips=Array.from({length:Math.min(Math.max(0,Number(upgrade)||0),3)},(_,i)=>'<circle cx="'+(23+i*9)+'" cy="62" r="2" fill="#ffe1a0"/>').join("");
    const glyph=['','<path d="M44 11h7" />','<path d="m48 9 4 4-4 4-4-4Z"/>','<path d="M48 9v7m-3-3h6"/>'][rank%4];
    const result='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" focusable="false" aria-hidden="true"><ellipse cx="32" cy="55" rx="24" ry="7" fill="#090d21" opacity=".5"/><g transform="translate('+r+' '+(r+1)+') scale(.89)" stroke="#14142b" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">'+svg+'</g><g stroke="'+light+'" fill="none" opacity=".7" stroke-width="1.1">'+glyph+'</g>'+tip+pips+'</svg>';
    if(cache.size>512)cache.clear();
    cache.set(k,result);return result;
  }
  window.LoItemArt = Object.freeze({sprite});
})();
