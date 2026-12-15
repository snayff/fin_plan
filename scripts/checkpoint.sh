#!/bin/sh
# Saves a checkpoint of the worktree's uncommitted work, or restores or drops the last one.
#
# A checkpoint is a commit of every tracked and untracked file the ignore rules leave in, made through a
# temporary index and kept at refs/checkpoints/<branch>. The branch, the index and the working tree are
# left as they were, so a developer agent can save one at any time without committing. Each checkpoint's
# parent is HEAD, so `git diff HEAD refs/checkpoints/<branch>` shows what it holds.
#
# Usage:
#   sh scripts/checkpoint.sh             save a checkpoint
#   sh scripts/checkpoint.sh --restore   write the last checkpoint's files over the working tree
#                                        (files it holds; nothing is deleted)
#   sh scripts/checkpoint.sh --drop      delete the branch's checkpoint ref (close-out does this)

set -eu

branch=$(git rev-parse --abbrev-ref HEAD) || { echo "Not in a git worktree." >&2; exit 1; }
if [ "$branch" = "HEAD" ]; then
    branch="detached-$(git rev-parse --short HEAD)"
fi
ref="refs/checkpoints/$branch"

case "${1:-}" in
    --drop)
        git update-ref -d "$ref"
        echo "dropped $ref"
        exit 0
        ;;
    --restore)
        git rev-parse --verify --quiet "$ref" >/dev/null || { echo "No checkpoint at $ref." >&2; exit 1; }
        git restore --source="$ref" --worktree -- .
        echo "restored $ref ($(git log -1 --format=%s "$ref"))"
        exit 0
        ;;
    "")
        ;;
    *)
        echo "Unknown option: $1" >&2
        exit 2
        ;;
esac

index=$(mktemp)
trap 'rm -f "$index"' EXIT
tree=$(GIT_INDEX_FILE="$index" sh -c 'git read-tree HEAD && git add -A && git write-tree')
stamp=$(date '+%Y-%m-%d %H:%M:%S')
commit=$(git commit-tree "$tree" -p HEAD -m "checkpoint $stamp of $branch")
git update-ref "$ref" "$commit"
changed=$(git diff --name-only HEAD "$commit" | wc -l | tr -d ' ')
echo "saved $ref at $(echo "$commit" | cut -c1-8): $changed file(s) differ from HEAD"
