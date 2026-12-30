/ Cheetah server script. Load it in the q process Cheetah connects to:
/   q path/to/cheetah.q -p 5001
/ Every message is evaluated with value, so only expose the port to clients you trust.

/ serialize with full float precision, then put the process setting back
.cheetah.json:{[x]
  p:system"P";
  system"P 17";
  r:@[{(1b;.j.j x)};x;{(0b;x)}];
  system"P ",string p;
  $[first r;last r;'last r]}

.cheetah.ok:{[d] r:value d`query; .cheetah.json `id`result!(d`id;r)}
.cheetah.fail:{[d;e] .j.j `id`error!(d`id;e)}

.z.ws:{[x]
  d:.j.k x;
  r:@[.cheetah.ok;d;.cheetah.fail[d]];
  neg[.z.w] r;}
