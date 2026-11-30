-- 0027: إظهار مصدر المفضّل وتاريخ تحديث الذوق في دليل العملاء (إلحاق أعمدة في نهاية العرض فقط)
create or replace view public.customer_directory as
 SELECT c.id,
    c.merchant_id,
    c.first_name,
    c.email,
    c.phone,
    c.location_consent,
    c.push_consent,
    c.contact_consent,
    c.favorite_item,
    c.birthday,
    c.status,
    c.source,
    c.origin_branch_id,
    c.invited_at,
    c.activated_at,
    c.last_visit_at,
    c.created_at,
    c.updated_at,
    w.id AS card_id,
    COALESCE(w.stamps_count, 0) AS stamps_count,
    COALESCE(w.lifetime_stamps, 0) AS lifetime_stamps,
    COALESCE(w.tier, 'فضية'::text) AS tier,
    COALESCE(w.status, 'none'::text) AS card_status,
    w.program_id,
    lp.stamps_required,
    lp.reward_text,
    b.name AS branch_name,
    b.city AS branch_city,
    ls.last_stamp_at,
    cl.id AS link_id,
    cl.token AS link_token,
    cl.status AS link_status,
    cl.channel AS link_channel,
    cl.sent_at AS link_sent_at,
    cl.opened_at AS link_opened_at,
    cl.activated_at AS link_activated_at,
    cl.expires_at AS link_expires_at,
    cl.created_at AS link_created_at,
    COALESCE(w.streak_weeks, 0) AS streak_weeks,
    COALESCE(w.longest_streak, 0) AS longest_streak,
    w.surprise_text,
    w.surprise_at,
    c.favorite_source,
    c.taste_updated_at
   FROM customers c
     LEFT JOIN wallet_cards w ON w.customer_id = c.id
     LEFT JOIN loyalty_programs lp ON lp.id = w.program_id
     LEFT JOIN branches b ON b.id = COALESCE(c.origin_branch_id, w.origin_branch_id)
     LEFT JOIN LATERAL ( SELECT max(s.created_at) AS last_stamp_at
           FROM stamps s
          WHERE s.card_id = w.id) ls ON true
     LEFT JOIN LATERAL ( SELECT k.id,
            k.merchant_id,
            k.customer_id,
            k.branch_id,
            k.token,
            k.status,
            k.channel,
            k.sent_at,
            k.opened_at,
            k.activated_at,
            k.expires_at,
            k.created_at,
            k.updated_at
           FROM card_links k
          WHERE k.customer_id = c.id
          ORDER BY k.created_at DESC
         LIMIT 1) cl ON true;
