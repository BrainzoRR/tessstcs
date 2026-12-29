"""Run from the data directory. No raw tracks or identities are exported.
Requires duckdb. majors/ holds CS2_MAJOR par_match; optional clean-v1 is
used for independent research comparisons only, never shipped to the app.
"""
from pathlib import Path
import duckdb as db

db.execute('set threads=2')
maps = "('de_dust2','de_mirage','de_inferno','de_ancient','de_anubis','de_cache','de_nuke','de_overpass')"

def show(sql):
    result = db.sql(sql)
    print(*result.columns, sep="\t")
    for row in result.fetchall():
        print(*row, sep="\t")

show(f"""
with samples as (
  select carte, match, numero_carte, round, seconde, part_marche_T, vitesse_T,
    T_gagne, premier_kill, premier_kill_venge, bombe_posee, temps_depuis_pose, site,
    smoke_lancees_T + smoke_lancees_CT as smoke,
    molotov_lances_T + molotov_lances_CT as fire
  from 'majors/*.parquet' where carte in {maps}
), rounds as (
  select carte, match, numero_carte, round,
    max(T_gagne) t_won, min(premier_kill) first_ct, max(site) planted_site,
    avg(part_marche_T) filter (where seconde between 15 and 50 and bombe_posee=0) walking,
    median(vitesse_T) filter (where seconde between 15 and 50 and bombe_posee=0) pace,
    min(seconde) filter (where premier_kill!=0) first_seen,
    max(premier_kill_venge) traded, max(smoke) smoke, max(fire) fire,
    min(seconde-temps_depuis_pose) filter (where bombe_posee=1) plant_time
  from samples group by all
)
select carte, count(*) rounds, round(1-avg(t_won),3) ct_win, round(avg((first_ct=-1)::int),3) ct_open, round(avg(walking),3) walk_share,
  round(median(pace)) speed, median(first_seen) first_interval,
  round(median(plant_time)) plant_seconds, round(avg(traded),3) first_traded,
  round(avg(smoke),2) smokes, round(avg(fire),2) fire,
  round(avg((planted_site>0)::int),3) plant_rate,
  round(avg((planted_site=1)::int) filter(where planted_site>0),3) a_share,
  round(avg(1-t_won) filter(where planted_site>0),3) retake_rate
from rounds group by 1 order by 1
""")

if Path("events.parquet").exists():
    show(f"""
    with shots as (
      select m.map_name, e.map_uid, e.real_round, e.time, e.a_slot, e.v_slot, e.v_place,
        sqrt(pow(ax-vx,2)+pow(ay-vy,2)) gap, thrusmoke, penetrated,
        row_number() over(partition by e.map_uid,e.real_round order by e.time,e.seq) n
      from 'events.parquet' e join 'maps.parquet' m using(map_uid)
      join 'rounds.parquet' r using(map_uid,real_round)
      where m.legal and not m.ambiguous and r.t_n=5 and r.ct_n=5
        and (r.end-r.freeze_end)/64 between 10 and 155
        and m.map_name in {maps} and e.type='kill' and not e.post_end
        and e.time between 0 and (r.end-r.freeze_end)/64
        and a_slot between 0 and 9 and v_slot between 0 and 9
        and floor(a_slot/5) != floor(v_slot/5)
        and weapon not in ('inferno','hegrenade','world','planted_c4','knife')
    ), direct as (select * from shots where not thrusmoke and not penetrated)
    select map_name, count(*) direct_kills,
      round(median(gap)) median_units, round(quantile_cont(gap,.90)) p90_units,
      round(100*avg((gap<350)::int),1) close_pct,
      round(median(time) filter(where n=1),1) first_seconds,
      round(100*avg((v_place='BombsiteA')::int),1) deaths_on_a_pct,
      round(100*avg((v_place='BombsiteB')::int),1) deaths_on_b_pct,
      mode(v_place) filter(where v_place not in ('BombsiteA','BombsiteB','')) common_offsite_death
    from direct group by 1 order by 1
    """)
