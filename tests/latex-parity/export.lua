-- Export helper: weaves figures and bands with librocade's own loom and writes what the
-- loom captured (the drawn paths, in design coordinates) and what it wove (the stitches).
local L = librocade
local function upv(f, name)
  for i = 1, 300 do
    local n, v = debug.getupvalue(f, i)
    if not n then break end
    if n == name then return v end
  end
  error("no upvalue " .. name)
end
local weave = upv(L.fitraster, "weave")
local pop = upv(L.fitraster, "pop")
local out = {}
LIEXPORT = {label = nil, out = out}
local function r6(v) return v end
L.finish = function()
  local S = pop()
  local all = S.prims
  local woven = {}
  for _, p in ipairs(all) do if p.kind ~= "stitchfill" then woven[#woven + 1] = p end end
  S.prims = woven
  local grid, gground, colours, isground, nc, nr = weave(S)
  S.prims = all
  local cells = {}
  for i, v in pairs(grid) do
    if not isground[v] then
      local c, r = i // nr, i % nr
      cells[#cells + 1] = {c, r, v}
    end
  end
  table.sort(cells, function(a, b) if a[2] ~= b[2] then return a[2] < b[2] end return a[1] < b[1] end)
  local cols = {}
  for i, c in ipairs(colours) do cols[i] = {r6(c[1]), r6(c[2]), r6(c[3]), isground[i] and 1 or 0} end
  local prims = {}
  for _, p in ipairs(S.prims) do
    local q = {kind = p.kind, rgb = p.rgb and {r6(p.rgb[1]), r6(p.rgb[2]), r6(p.rgb[3])} or nil,
               width = p.width and r6(p.width) or nil, dash = p.dash, phase = p.phase,
               centre = p.centre, axisb = p.axisb or nil, subs = {}}
    if p.kind == "chart" then q.rows = p.rows; q.cols = p.cols; q.flip = p.flip; q.lattice = p.lattice end
    if p.kind == "stitchfill" then q.box = p.box; q.test = p.test; q.rgbA = p.rgbA; q.rgbB = p.rgbB; q.axisb = p.axisb end
    if p.sf then q.sf = true end
    for _, sb in ipairs(p.subs or {}) do
      local pts = {}
      for _, pt in ipairs(sb.pts) do pts[#pts + 1] = {r6(pt[1]), r6(pt[2])} end
      q.subs[#q.subs + 1] = {pts = pts, closed = sb.closed or nil, rect = sb.rect or nil}
    end
    prims[#prims + 1] = q
  end
  local meta = {offset = token.get_macro("offset"), fC = token.get_macro("li@fCindex"),
                unit = token.get_macro("unit"), figx = token.get_macro("li@figx"),
                stc = token.get_macro("li@stc")}
  out[#out + 1] = {label = LIEXPORT.label, meta = meta, x0 = S.x0, y0 = S.y0, x1 = S.x1, y1 = S.y1,
                   P = S.P, lattice = S.lattice, nc = nc, nr = nr, cells = cells, colours = cols, prims = prims}
end
L.designreporttex = function() end
local function enc(v, buf)
  local t = type(v)
  if t == "nil" then buf[#buf + 1] = "null"
  elseif t == "boolean" then buf[#buf + 1] = v and "true" or "false"
  elseif t == "number" then
    if v == math.floor(v) and math.abs(v) < 1e15 then buf[#buf + 1] = string.format("%d", v)
    else buf[#buf + 1] = string.format("%.17g", v) end
  elseif t == "string" then buf[#buf + 1] = string.format("%q", v):gsub("\\\n", "\\n")
  elseif t == "table" then
    local n = #v
    local isarr = n > 0 or next(v) == nil
    if isarr then
      buf[#buf + 1] = "["
      for i = 1, n do if i > 1 then buf[#buf + 1] = "," end enc(v[i], buf) end
      buf[#buf + 1] = "]"
    else
      buf[#buf + 1] = "{"
      local first = true
      local keys = {}
      for k in pairs(v) do keys[#keys + 1] = tostring(k) end
      table.sort(keys)
      for _, k in ipairs(keys) do
        local val = v[k]
        if val == nil then val = v[tonumber(k)] end
        if not first then buf[#buf + 1] = "," end
        first = false
        buf[#buf + 1] = string.format("%q", k) .. ":"
        enc(val, buf)
      end
      buf[#buf + 1] = "}"
    end
  end
end
function LIEXPORT.write(path)
  local buf = {}
  enc(out, buf)
  local f = io.open(path, "w")
  f:write(table.concat(buf))
  f:close()
end
-- \LiStitchFill: recorded as a directive (its box, test and colours in figure units), and
-- the stitches it draws are tagged so that the build can tell them from the outlines
function LIEXPORT.sfbegin(x0, x1, y0, y1, test, rgbA, rgbB, axisb)
  local st = upv(L.capture, "state")
  if not st then return end
  local function rgb(s)
    if s == "" then return nil end
    local a, b, c = s:match("([^,]+),([^,]+),([^,]+)")
    return {tonumber(a), tonumber(b), tonumber(c)}
  end
  st.prims[#st.prims + 1] = {kind = "stitchfill", box = {x0, x1, y0, y1}, test = test,
    rgbA = rgb(rgbA), rgbB = rgb(rgbB), axisb = axisb, subs = {}}
  LIEXPORT.sfstart = #st.prims + 1
end
function LIEXPORT.sfend()
  local st = upv(L.capture, "state")
  if not st or not LIEXPORT.sfstart then return end
  for i = LIEXPORT.sfstart, #st.prims do st.prims[i].sf = true end
  LIEXPORT.sfstart = nil
end
