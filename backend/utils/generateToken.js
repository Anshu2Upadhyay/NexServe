const jwt = require("jsonwebtoken");
const generateToken = (id, role, tokenVersion = 0) => jwt.sign(
    { id, role, tokenVersion: Number(tokenVersion || 0) },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
);
module.exports = generateToken;
