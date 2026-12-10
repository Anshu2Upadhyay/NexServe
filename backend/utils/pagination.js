const parsePagination = (req, defaultLimit = 20, maxLimit = 100) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const requested = Number.parseInt(req.query.limit, 10) || defaultLimit;
    const limit = Math.min(maxLimit, Math.max(1, requested));
    return { page, limit, skip: (page - 1) * limit };
};
const paginationMeta = ({ page, limit }, total) => ({
    page, limit, total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    hasNextPage: page * limit < total,
    hasPreviousPage: page > 1,
});
module.exports = { parsePagination, paginationMeta };
