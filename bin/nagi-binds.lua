-- The binds of default/hypr/bindings.lua as data: `lua nagi-binds.lua <repo>` prints a JSON
-- list, in the order they are bound, with their default keys (bin/nagi-keys.mjs). `hl` here
-- is a stand-in that does nothing: no Hyprland, no file of the user is read.
local repo = assert(arg[1], "usage: nagi-binds.lua <repo>")

local nothing
nothing = setmetatable({}, { __index = function() return nothing end, __call = function() return nothing end })
hl = nothing
nagi_path = repo
nagi_binds_dump = true
dofile(repo .. "/default/hypr/bindings.lua")

local function str(s)
  return '"' .. tostring(s):gsub('[%c"\\]', function(c) return string.format("\\u%04x", c:byte()) end) .. '"'
end

local out = {}
for _, b in ipairs(nagi_binds) do
  out[#out + 1] = string.format('{"id":%s,"category":%s,"keys":%s,"description":%s,"locked":%s,"mouse":%s,"group":%s,"name":%s,"reason":%s,"follows":%s}',
    str(b.id), str(b.category), str(b.keys), str(b.description), b.locked and "true" or "false",
    b.mouse and "true" or "false", str(b.group), str(b.name), str(b.reason), str(b.follows or ""))
end
io.write("[" .. table.concat(out, ",\n") .. "]\n")
