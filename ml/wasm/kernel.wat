;; Rekenkern voor de netwerken: vermenigvuldigen en optellen met vier getallen tegelijk (SIMD).
;; Bouwen: node build.mjs (schrijft supabase/functions/_shared/cnn/kernel.ts).
(module
  (memory (export "memory") 16)

  ;; 1x1-convolutie. x: in*size, w: out*in, b: out, y: out*size (kommagetallen van 4 bytes).
  ;; Werkt in stroken van 'step' punten, zodat alles in het snelle geheugen past.
  (func (export "pointwise") (param $x i32) (param $w i32) (param $b i32) (param $y i32)
        (param $in i32) (param $out i32) (param $size i32)
    (local $from i32) (local $n i32) (local $o i32) (local $i i32) (local $j i32) (local $row i32) (local $end i32)
    (local $py i32) (local $p0 i32) (local $p1 i32) (local $p2 i32) (local $p3 i32) (local $stride i32)
    (local $w0 v128) (local $w1 v128) (local $w2 v128) (local $w3 v128)
    (local.set $stride (i32.shl (local.get $size) (i32.const 2)))
    (block $done (loop $strip
      (br_if $done (i32.ge_u (local.get $from) (local.get $size)))
      ;; n = min(step, size - from), in punten; size is altijd een viervoud (de aanroeper zorgt daarvoor)
      (local.set $n (i32.sub (local.get $size) (local.get $from)))
      (if (i32.gt_u (local.get $n) (i32.const 1024)) (then (local.set $n (i32.const 1024))))
      (local.set $end (i32.shl (local.get $n) (i32.const 2)))
      (local.set $o (i32.const 0))
      (block $outs (loop $eachout
        (br_if $outs (i32.ge_u (local.get $o) (local.get $out)))
        (local.set $py (i32.add (local.get $y) (i32.add (i32.mul (local.get $o) (local.get $stride)) (i32.shl (local.get $from) (i32.const 2)))))
        (local.set $w0 (v128.load32_splat (i32.add (local.get $b) (i32.shl (local.get $o) (i32.const 2)))))
        (local.set $j (i32.const 0))
        (loop $fill
          (v128.store (i32.add (local.get $py) (local.get $j)) (local.get $w0))
          (br_if $fill (i32.lt_u (local.tee $j (i32.add (local.get $j) (i32.const 16))) (local.get $end))))
        (local.set $row (i32.add (local.get $w) (i32.shl (i32.mul (local.get $o) (local.get $in)) (i32.const 2))))
        (local.set $p0 (i32.add (local.get $x) (i32.shl (local.get $from) (i32.const 2))))
        (local.set $i (i32.const 0))
        (block $ins (loop $eachin
          (br_if $ins (i32.ge_u (local.get $i) (local.get $in)))
          (local.set $w0 (v128.load32_splat (local.get $row)))
          (local.set $w1 (v128.load32_splat offset=4 (local.get $row)))
          (local.set $w2 (v128.load32_splat offset=8 (local.get $row)))
          (local.set $w3 (v128.load32_splat offset=12 (local.get $row)))
          (local.set $p1 (i32.add (local.get $p0) (local.get $stride)))
          (local.set $p2 (i32.add (local.get $p1) (local.get $stride)))
          (local.set $p3 (i32.add (local.get $p2) (local.get $stride)))
          (local.set $j (i32.const 0))
          (loop $sum
            (v128.store (i32.add (local.get $py) (local.get $j))
              (f32x4.add (v128.load (i32.add (local.get $py) (local.get $j)))
                (f32x4.add
                  (f32x4.add (f32x4.mul (local.get $w0) (v128.load (i32.add (local.get $p0) (local.get $j))))
                             (f32x4.mul (local.get $w1) (v128.load (i32.add (local.get $p1) (local.get $j)))))
                  (f32x4.add (f32x4.mul (local.get $w2) (v128.load (i32.add (local.get $p2) (local.get $j))))
                             (f32x4.mul (local.get $w3) (v128.load (i32.add (local.get $p3) (local.get $j))))))))
            (br_if $sum (i32.lt_u (local.tee $j (i32.add (local.get $j) (i32.const 16))) (local.get $end))))
          (local.set $p0 (i32.add (local.get $p3) (local.get $stride)))
          (local.set $row (i32.add (local.get $row) (i32.const 16)))
          (local.set $i (i32.add (local.get $i) (i32.const 4)))
          (br $eachin)))
        (local.set $o (i32.add (local.get $o) (i32.const 1)))
        (br $eachout)))
      (local.set $from (i32.add (local.get $from) (local.get $n)))
      (br $strip)))))
