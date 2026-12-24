// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

/// @title CodeStorage
/// @notice Keeps large files as contract code, which costs a fraction of storage slots
library CodeStorage {
  uint256 internal constant MAX_SIZE = 24_575;

  error FileTooLarge(uint256 size);
  error WriteFailed();

  function write(bytes memory data) internal returns (address pointer) {
    if (data.length > MAX_SIZE) revert FileTooLarge(data.length);
    // Init code that returns everything after its own eleven bytes. The leading STOP keeps the result uncallable.
    bytes memory code = abi.encodePacked(hex'600b5981380380925939f300', data);
    assembly ('memory-safe') {
      pointer := create(0, add(code, 32), mload(code))
    }
    if (pointer == address(0)) revert WriteFailed();
  }

  function read(address pointer) internal view returns (bytes memory data) {
    uint256 size = pointer.code.length - 1;
    data = new bytes(size);
    assembly ('memory-safe') {
      extcodecopy(pointer, add(data, 32), 1, size)
    }
  }
}
