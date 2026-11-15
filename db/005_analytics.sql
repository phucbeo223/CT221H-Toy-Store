-- 005 · Phân tích dữ liệu trong PostgreSQL: dự báo nhu cầu, phân loại khách hàng
-- và thủ tục sinh dữ liệu lịch sử để các phân tích có đủ dữ liệu.

-- =====================================================================
-- 1. Số lượng bán theo ngày của một sản phẩm (ngày không bán = 0), dùng để vẽ biểu đồ.
-- =====================================================================
CREATE OR REPLACE FUNCTION product_daily_sales(p_product_id integer, p_days integer DEFAULT 90)
RETURNS TABLE(day date, quantity integer) LANGUAGE sql STABLE AS $$
  SELECT d.day, COALESCE(s.qty,0)::int
  FROM (SELECT (current_date-p_days+g-1) AS day FROM generate_series(1,p_days) g) d
  LEFT JOIN (
    SELECT o.created_at::date AS day, sum(i.quantity) AS qty
    FROM orders o JOIN order_items i ON i.order_id=o.id
    WHERE i.product_id=p_product_id AND o.status<>'cancelled'
      AND o.created_at>=current_date-p_days AND o.created_at<current_date
    GROUP BY 1
  ) s ON s.day=d.day
  ORDER BY d.day
$$;

-- =====================================================================
-- 2. Dự báo nhu cầu p_horizon ngày tới từ p_history ngày gần nhất.
--    Hai phương pháp:
--      • Trung bình trượt: dự báo = trung bình mỗi ngày × số ngày.
--      • Hồi quy tuyến tính: qty = a + b·t (regr_intercept, regr_slope), có xu hướng tăng/giảm.
--    Kiểm tra lại (backtest): huấn luyện trên phần đầu, đo sai số MAE trên p_horizon ngày cuối,
--    phương pháp nào sai số nhỏ hơn thì được chọn cho sản phẩm đó.
-- =====================================================================
CREATE OR REPLACE FUNCTION forecast_product_demand(p_horizon integer DEFAULT 7, p_history integer DEFAULT 28)
RETURNS TABLE(
  product_id integer, name text, category text, image_url text, stock integer, sold_count integer,
  sold_history integer, avg_daily numeric, lr_intercept numeric, lr_slope numeric,
  ma_forecast integer, lr_forecast integer, mae_ma numeric, mae_lr numeric,
  method text, forecast integer, days_left numeric, restock integer
) LANGUAGE plpgsql STABLE AS $$
#variable_conflict use_column
BEGIN
  IF p_horizon IS NULL OR p_horizon<1 OR p_horizon>30 OR p_history IS NULL OR p_history<p_horizon+7 OR p_history>365 THEN
    RAISE EXCEPTION 'Tham số không hợp lệ: số ngày dự báo 1–30, số ngày lịch sử ≥ dự báo + 7 và ≤ 365';
  END IF;
  RETURN QUERY
  WITH days AS (
    SELECT g AS t, current_date-p_history+g-1 AS day FROM generate_series(1,p_history) g
  ), sales AS (
    SELECT i.product_id AS pid, o.created_at::date AS day, sum(i.quantity)::numeric AS qty
    FROM orders o JOIN order_items i ON i.order_id=o.id
    WHERE o.status<>'cancelled' AND o.created_at>=current_date-p_history AND o.created_at<current_date
    GROUP BY 1,2
  ), grid AS (
    SELECT p.id AS pid, d.t, COALESCE(s.qty,0) AS qty
    FROM products p CROSS JOIN days d LEFT JOIN sales s ON s.pid=p.id AND s.day=d.day
    WHERE p.active
  ), fit AS (
    SELECT g.pid,
      sum(g.qty) AS total, avg(g.qty) AS avg_all,
      COALESCE(regr_intercept(g.qty,g.t),0)::numeric AS a, COALESCE(regr_slope(g.qty,g.t),0)::numeric AS b,
      avg(g.qty) FILTER (WHERE g.t<=p_history-p_horizon) AS avg_train,
      COALESCE(regr_intercept(g.qty,g.t) FILTER (WHERE g.t<=p_history-p_horizon),0)::numeric AS a_train,
      COALESCE(regr_slope(g.qty,g.t) FILTER (WHERE g.t<=p_history-p_horizon),0)::numeric AS b_train
    FROM grid g GROUP BY g.pid
  ), backtest AS (
    SELECT g.pid,
      avg(abs(f.avg_train-g.qty)) AS mae_ma,
      avg(abs(greatest(0,f.a_train+f.b_train*g.t)-g.qty)) AS mae_lr
    FROM grid g JOIN fit f ON f.pid=g.pid
    WHERE g.t>p_history-p_horizon GROUP BY g.pid
  ), scored AS (
    SELECT f.pid, f.total, f.avg_all, f.a, f.b, bt.mae_ma, bt.mae_lr,
      ceil(f.avg_all*p_horizon)::int AS ma_fc,
      ceil((SELECT sum(greatest(0,f.a+f.b*(p_history+k))) FROM generate_series(1,p_horizon) k))::int AS lr_fc
    FROM fit f JOIN backtest bt ON bt.pid=f.pid
  ), chosen AS (
    SELECT s.*, (s.mae_lr<s.mae_ma) AS use_lr,
      CASE WHEN s.mae_lr<s.mae_ma THEN s.lr_fc ELSE s.ma_fc END AS fc
    FROM scored s
  )
  SELECT p.id, p.name, p.category, p.image_url, p.stock, p.sold_count,
    c.total::int, round(c.avg_all,3), round(c.a,4), round(c.b,4),
    c.ma_fc, c.lr_fc, round(c.mae_ma,3), round(c.mae_lr,3),
    CASE WHEN c.use_lr THEN 'Hồi quy tuyến tính' ELSE 'Trung bình trượt' END,
    c.fc,
    CASE WHEN c.fc>0 THEN round(p.stock::numeric/(c.fc::numeric/p_horizon),1) END,
    greatest(0,2*c.fc-p.stock)
  FROM chosen c JOIN products p ON p.id=c.pid
  ORDER BY (CASE WHEN c.fc>0 THEN p.stock::numeric/(c.fc::numeric/p_horizon) END) ASC NULLS LAST, c.fc DESC, p.id;
END $$;

-- =====================================================================
-- 3. Phân loại khách hàng RFM dựa trên phân phối dữ liệu thật.
--    R (mua gần đây), F (tần suất), M (tổng chi) được chấm 1–5 theo phân vị
--    cume_dist(): khách có giá trị bằng nhau nhận cùng điểm, không dùng ngưỡng cố định.
-- =====================================================================
CREATE OR REPLACE FUNCTION customer_segments(p_window_days integer DEFAULT 180)
RETURNS TABLE(
  user_id uuid, name text, email text, last_order_at timestamptz, recency_days integer,
  frequency integer, monetary bigint, r_score integer, f_score integer, m_score integer, segment text
) LANGUAGE sql STABLE AS $$
  WITH stats AS (
    SELECT u.id, u.name, u.email, max(o.created_at) AS last_at, count(o.id)::int AS freq, COALESCE(sum(o.total),0)::bigint AS money
    FROM users u
    LEFT JOIN orders o ON o.user_id=u.id AND o.status<>'cancelled' AND o.created_at>=now()-make_interval(days=>p_window_days)
    WHERE u.role='customer'
    GROUP BY u.id
  ), scored AS (
    SELECT s.*, (current_date-s.last_at::date)::int AS rec,
      -- R theo số ngày kể từ lần mua cuối (khách mua cùng ngày cùng điểm); càng gần đây điểm càng cao.
      ceil(cume_dist() OVER (ORDER BY (current_date-s.last_at::date) DESC)*5)::int AS r,
      ceil(cume_dist() OVER (ORDER BY s.freq)*5)::int AS f,
      ceil(cume_dist() OVER (ORDER BY s.money)*5)::int AS m
    FROM stats s WHERE s.freq>0
  )
  SELECT id, name, email, last_at AS last_order_at, rec AS recency_days, freq AS frequency, money AS monetary, r, f, m,
    CASE WHEN r>=4 AND f>=4 THEN 'Thân thiết'
         WHEN r>=4 AND f<=2 THEN 'Khách mới'
         WHEN r>=3 THEN 'Tiềm năng'
         WHEN f>=3 THEN 'Cần chăm sóc'
         ELSE 'Sắp rời bỏ' END AS segment
  FROM scored
  UNION ALL
  SELECT id, name, email, NULL, NULL, 0, 0, NULL, NULL, NULL, 'Chưa mua hàng' FROM stats WHERE freq=0
  ORDER BY monetary DESC, name
$$;

-- =====================================================================
-- 4. Sinh dữ liệu lịch sử bán hàng (p_days ngày, p_customers khách) để phân tích.
--    Mặc định 90 ngày và 400 khách: khoảng 45 đơn/ngày chia cho nhiều khách nên tần suất mua của mỗi khách hợp lý.
--    • 4 kiểu khách: thân thiết, thường xuyên, mới (chỉ mua 21 ngày gần đây), rời bỏ (chỉ mua > 45 ngày trước).
--    • Sản phẩm có xu hướng tăng, giảm hoặc ổn định; cuối tuần bán nhiều hơn.
--    • Ghi trực tiếp vào orders/order_items/payments ở chế độ app.bulk_load: trigger đồng bộ
--      sold_count và ràng buộc thanh toán vẫn chạy, nhưng không gửi thông báo/ghi nhật ký từng dòng.
--    • Không đổi tồn kho hiện tại (đây là đơn trong quá khứ). Gọi lại lần hai sẽ bỏ qua.
-- =====================================================================
CREATE OR REPLACE PROCEDURE generate_sales_history(
  IN p_days integer, IN p_customers integer,
  OUT p_orders integer, OUT p_new_customers integer
) LANGUAGE plpgsql AS $$
DECLARE
  first_names text[]:=ARRAY['An','Bình','Châu','Dũng','Giang','Hà','Hải','Hạnh','Hiếu','Hòa','Hùng','Huy','Khang','Khoa','Lan','Linh','Long','Mai','Minh','My','Nam','Ngân','Ngọc','Nhi','Phong','Phúc','Quân','Quỳnh','Sơn','Tâm','Thảo','Thư','Trang','Trí','Trung','Tú','Uyên','Vân','Việt','Vy'];
  last_names text[]:=ARRAY['Nguyễn','Trần','Lê','Phạm','Hoàng','Võ','Đặng','Bùi','Đỗ','Hồ','Ngô','Dương'];
  middle_names text[]:=ARRAY['Văn','Thị','Minh','Gia','Ngọc','Hoàng','Thanh','Bảo'];
  loyal uuid[]:='{}'; regular uuid[]:='{}'; newc uuid[]:='{}'; lapsed uuid[]:='{}';
  pids integer[]; prices bigint[]; base numeric[]:='{}'; trend integer[]:='{}';
  n integer; k integer; d integer; j integer; daily integer; items integer; v_qty integer;
  progress numeric; w numeric; x numeric; v_user uuid; v_order uuid; picked integer[];
  v_total bigint; v_method text; v_status text; v_pay text; created timestamptz; cname text;
BEGIN
  p_orders:=0; p_new_customers:=0;
  IF p_days IS NULL OR p_days<30 OR p_days>365 OR p_customers IS NULL OR p_customers<5 OR p_customers>500 THEN
    RAISE EXCEPTION 'Tham số không hợp lệ: 30–365 ngày, 5–500 khách';
  END IF;
  IF EXISTS(SELECT 1 FROM users WHERE email LIKE '%@lichsu.toyjoy.vn') THEN
    SELECT count(*) INTO p_orders FROM orders o JOIN users u ON u.id=o.user_id WHERE u.email LIKE '%@lichsu.toyjoy.vn';
    RAISE NOTICE 'generate_sales_history: đã có % đơn lịch sử, bỏ qua.', p_orders;
    RETURN;
  END IF;
  SELECT array_agg(id ORDER BY id), array_agg(price ORDER BY id) INTO pids, prices FROM products WHERE active;
  n:=COALESCE(array_length(pids,1),0);
  IF n=0 THEN RAISE EXCEPTION 'Chưa có sản phẩm đang bán để sinh lịch sử'; END IF;

  PERFORM set_config('app.bulk_load','on',true);
  PERFORM setseed(0.2026);

  -- Mỗi sản phẩm: mức bán cơ bản và xu hướng (+1 tăng, -1 giảm, 0 ổn định).
  FOR k IN 1..n LOOP
    base[k]:=0.4+random();
    trend[k]:=CASE WHEN k%5=0 THEN 1 WHEN k%5=1 THEN -1 ELSE 0 END;
  END LOOP;

  FOR k IN 1..p_customers LOOP
    cname:=last_names[1+k%12]||' '||middle_names[1+(k/12)%8]||' '||first_names[1+(k*7+k/96)%40];
    INSERT INTO users(name,email,password_hash,wallet_balance,created_at)
    VALUES(cname,'kh'||lpad(k::text,3,'0')||'@lichsu.toyjoy.vn','!',0,now()-make_interval(days=>p_days+10))
    RETURNING id INTO v_user;
    IF k<=p_customers*0.2 THEN loyal:=loyal||v_user;
    ELSIF k<=p_customers*0.5 THEN regular:=regular||v_user;
    ELSIF k<=p_customers*0.7 THEN newc:=newc||v_user;
    ELSE lapsed:=lapsed||v_user; END IF;
    p_new_customers:=p_new_customers+1;
  END LOOP;

  FOR d IN REVERSE p_days..1 LOOP
    progress:=(p_days-d)::numeric/p_days;
    daily:=round(40*(0.8+0.5*progress)*(CASE WHEN extract(isodow FROM current_date-d)>=6 THEN 1.35 ELSE 1 END)*(0.85+0.3*random()));
    FOR j IN 1..daily LOOP
      -- Chọn khách theo trọng số kiểu khách và khoảng thời gian hoạt động.
      x:=random()*(5+3+(CASE WHEN d<=21 THEN 4 ELSE 0 END)+(CASE WHEN d>45 THEN 3 ELSE 0 END));
      IF x<5 THEN v_user:=loyal[1+floor(random()*array_length(loyal,1))::int];
      ELSIF x<8 THEN v_user:=regular[1+floor(random()*array_length(regular,1))::int];
      ELSIF d<=21 AND x<12 THEN v_user:=newc[1+floor(random()*array_length(newc,1))::int];
      ELSE v_user:=lapsed[1+floor(random()*array_length(lapsed,1))::int]; END IF;

      v_method:=CASE WHEN random()<0.4 THEN 'wallet' ELSE 'cod' END;
      IF d>7 THEN v_status:=CASE WHEN random()<0.05 THEN 'cancelled' ELSE 'completed' END;
      ELSIF d>2 THEN v_status:=CASE WHEN random()<0.5 THEN 'shipping' ELSE 'completed' END;
      ELSE v_status:=CASE WHEN v_method='wallet' THEN 'paid' ELSE 'pending' END; END IF;
      v_pay:=CASE WHEN v_status='completed' THEN 'paid'
                WHEN v_status='cancelled' THEN CASE WHEN v_method='wallet' THEN 'refunded' ELSE 'cancelled' END
                WHEN v_method='wallet' THEN 'paid' ELSE 'pending' END;
      created:=(current_date-d)+make_interval(hours=>8+floor(random()*13)::int,mins=>floor(random()*60)::int);

      -- Chọn 1–3 món theo trọng số sản phẩm × xu hướng (lấy mẫu chấp nhận/loại bỏ).
      items:=least(n,1+floor(random()*random()*3)::int); picked:='{}'; v_total:=0;
      WHILE coalesce(array_length(picked,1),0)<items LOOP
        k:=1+floor(random()*n)::int;
        w:=base[k]*CASE trend[k] WHEN 1 THEN 0.4+1.2*progress WHEN -1 THEN 1.6-1.2*progress ELSE 1 END;
        IF random()*2.24<w AND NOT (k=ANY(picked)) THEN picked:=picked||k; END IF;
      END LOOP;
      FOREACH k IN ARRAY picked LOOP v_total:=v_total+prices[k]; END LOOP;
      v_qty:=CASE WHEN random()<0.2 THEN 2 ELSE 1 END;
      v_total:=v_total*v_qty;

      INSERT INTO orders(user_id,total,status,payment_method,address,request_key,created_at)
      VALUES(v_user,v_total,v_status,v_method,jsonb_build_object('name','Khách lịch sử','phone','0900000000','detail','Dữ liệu lịch sử giả lập'),'history-'||gen_random_uuid(),created)
      RETURNING id INTO v_order;
      FOREACH k IN ARRAY picked LOOP
        INSERT INTO order_items(order_id,product_id,quantity,unit_price) VALUES(v_order,pids[k],v_qty,prices[k]);
      END LOOP;
      INSERT INTO payments(order_id,amount,method,status,updated_at) VALUES(v_order,v_total,v_method,v_pay,created);
      p_orders:=p_orders+1;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'generate_sales_history: đã tạo % khách và % đơn trong % ngày.', p_new_customers, p_orders, p_days;
END $$;

COMMENT ON FUNCTION product_daily_sales IS 'Số lượng bán mỗi ngày của một sản phẩm (ngày không bán = 0).';
COMMENT ON FUNCTION forecast_product_demand IS 'Dự báo nhu cầu: so sánh trung bình trượt với hồi quy tuyến tính (regr_slope/regr_intercept), chọn phương pháp có MAE nhỏ hơn khi kiểm tra trên các ngày cuối.';
COMMENT ON FUNCTION customer_segments IS 'Phân loại khách RFM: chấm R, F, M từ 1–5 theo phân vị cume_dist() của dữ liệu thật.';
COMMENT ON PROCEDURE generate_sales_history IS 'Sinh dữ liệu lịch sử bán hàng (khách, đơn, thanh toán) để phân tích; chạy lại sẽ bỏ qua. OUT: số đơn, số khách mới.';
